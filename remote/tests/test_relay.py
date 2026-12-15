import asyncio
import importlib.util
import unittest
from pathlib import Path

from aiohttp.test_utils import TestClient, TestServer

spec = importlib.util.spec_from_file_location("darts_remote", Path(__file__).parents[1] / "main.py")
relay = importlib.util.module_from_spec(spec)
spec.loader.exec_module(relay)


class RelayTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        relay.ROOMS.clear()
        self.client = TestClient(TestServer(relay.create_app()))
        await self.client.start_server()
        self.original_url = relay.PUBLIC_URL
        relay.PUBLIC_URL = str(self.client.make_url("/")).rstrip("/")
        self.tv_headers = {"Origin": "http://localhost:8000"}
        self.phone_headers = {"Origin": relay.PUBLIC_URL}

    async def asyncTearDown(self):
        await self.client.close()
        relay.PUBLIC_URL = self.original_url
        relay.ROOMS.clear()

    async def receive(self, ws):
        return await asyncio.wait_for(ws.receive_json(), 3)

    async def test_knockout_icon_is_served_as_png(self):
        response = await self.client.get("/assets/knockout-pins.png")
        self.assertEqual(response.status, 200)
        self.assertEqual(response.content_type, "image/png")
        self.assertTrue((await response.read()).startswith(b"\x89PNG\r\n\x1a\n"))

    async def create_room(self):
        tv = await self.client.ws_connect("/ws", headers=self.tv_headers)
        await tv.send_json({"type": "create", "role": "tv"})
        created = await self.receive(tv)
        self.assertEqual(created["type"], "created")
        phone_token = created["url"].split("#")[1]
        return tv, created["token"], phone_token

    async def join_phone(self, token, phone_id="a" * 32):
        phone = await self.client.ws_connect("/ws", headers=self.phone_headers)
        await phone.send_json({"type": "join", "role": "phone", "token": token, "phoneId": phone_id})
        return phone, await self.receive(phone)

    async def test_one_phone_relay_and_reconnect(self):
        tv, tv_token, phone_token = await self.create_room()
        phone, joined = await self.join_phone(phone_token)
        self.assertEqual(joined, {"type": "joined", "peer": True})
        self.assertEqual((await self.receive(tv))["type"], "peer")
        await phone.send_json({"type": "command", "action": "submit", "revision": 4})
        self.assertEqual((await self.receive(tv))["action"], "submit")
        await tv.send_json({"type": "result", "state": {"revision": 5}, "error": ""})
        self.assertEqual((await self.receive(phone))["state"]["revision"], 5)

        other, denied = await self.join_phone(phone_token, "b" * 32)
        self.assertEqual(denied["type"], "occupied")
        await other.close()
        await phone.close()
        self.assertFalse((await self.receive(tv))["connected"])
        phone, joined = await self.join_phone(phone_token)
        self.assertTrue(joined["peer"])
        self.assertTrue((await self.receive(tv))["connected"])

        await tv.close()
        self.assertFalse((await self.receive(phone))["connected"])
        tv = await self.client.ws_connect("/ws", headers=self.tv_headers)
        await tv.send_json({"type": "join", "role": "tv", "token": tv_token})
        self.assertTrue((await self.receive(tv))["peer"])
        self.assertTrue((await self.receive(phone))["connected"])
        await tv.send_json({"type": "disconnect"})
        self.assertEqual((await self.receive(phone))["type"], "expired")
        self.assertNotIn(phone_token, relay.ROOMS)

    async def test_origin_and_role_tokens_are_separate(self):
        response = await self.client.get("/ws", headers={"Origin": "https://evil.example"})
        self.assertEqual(response.status, 403)
        tv, tv_token, phone_token = await self.create_room()
        phone, denied = await self.join_phone(tv_token)
        self.assertEqual(denied["type"], "expired")
        await phone.close()
        fake_tv = await self.client.ws_connect("/ws", headers=self.tv_headers)
        await fake_tv.send_json({"type": "join", "role": "tv", "token": phone_token})
        self.assertEqual((await self.receive(fake_tv))["type"], "expired")
        await fake_tv.close()
        await tv.close()


if __name__ == "__main__":
    unittest.main()
