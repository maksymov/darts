import asyncio
import base64
import io
import json
import logging
import os
import secrets
import time
from pathlib import Path

import qrcode
import qrcode.image.svg
from aiohttp import WSMsgType, web

PUBLIC_URL = os.environ.get("PUBLIC_URL", "http://localhost:8080").rstrip("/")
ALLOWED_TV_ORIGINS = {
    "https://xn----7sbbn2akndesll.xn--p1ai",
    "http://localhost:8000",
    "http://127.0.0.1:8000",
}
ROOM_TTL = 600
MAX_ROOMS = 1000
ROOMS = {}
ROOT = Path(__file__).parent
log = logging.getLogger("remote")


def remove_room(room):
    ROOMS.pop(room["tv_token"], None)
    ROOMS.pop(room["phone_token"], None)


def expire_rooms():
    now = time.monotonic()
    for room in list(ROOMS.values()):
        if room["tv"] is None and now - room["last_tv"] > ROOM_TTL:
            remove_room(room)


async def send(ws, value):
    if ws is not None and not ws.closed:
        await ws.send_json(value)


async def index(request):
    return web.FileResponse(ROOT / "remote.html", headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"})


async def static_file(request):
    name = request.match_info["name"]
    if name not in ("remote.js", "remote.css", "knockout-pins.png", "sector-stack.png", "x01-logo.png"):
        raise web.HTTPNotFound()
    return web.FileResponse(ROOT / name, headers={"Cache-Control": "no-cache"})


async def socket(request):
    origin = request.headers.get("Origin", "")
    if origin not in ALLOWED_TV_ORIGINS and origin != PUBLIC_URL:
        raise web.HTTPForbidden(text="Origin not allowed")
    ws = web.WebSocketResponse(heartbeat=25, max_msg_size=65536)
    await ws.prepare(request)
    room = None
    role = None
    try:
        async with asyncio.timeout(10):
            first = await ws.receive()
        if first.type != WSMsgType.TEXT:
            return ws
        try:
            auth = json.loads(first.data)
        except (json.JSONDecodeError, TypeError):
            await ws.close(code=1008, message=b"Invalid authentication")
            return ws
        if not isinstance(auth, dict):
            await ws.close(code=1008, message=b"Invalid authentication")
            return ws
        expire_rooms()
        role = auth.get("role")
        if role == "tv" and origin in ALLOWED_TV_ORIGINS and auth.get("type") == "create":
            if len(ROOMS) // 2 >= MAX_ROOMS:
                await send(ws, {"type": "error", "message": "Сервер занят. Попробуйте позже."})
                return ws
            tv_token, phone_token = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
            room = {"tv_token": tv_token, "phone_token": phone_token, "tv": ws, "phone": None,
                    "phone_id": None, "last_tv": time.monotonic()}
            ROOMS[tv_token] = ROOMS[phone_token] = room
            url = PUBLIC_URL + "/#" + phone_token
            image = qrcode.make(url, image_factory=qrcode.image.svg.SvgPathImage)
            output = io.BytesIO()
            image.save(output)
            await send(ws, {"type": "created", "token": tv_token, "url": url,
                            "qr": base64.b64encode(output.getvalue()).decode("ascii")})
        elif role in ("tv", "phone") and auth.get("type") == "join":
            token = auth.get("token")
            room = ROOMS.get(token) if isinstance(token, str) else None
            if not room or token != room[role + "_token"] or (role == "tv" and origin not in ALLOWED_TV_ORIGINS) or (role == "phone" and origin != PUBLIC_URL):
                await send(ws, {"type": "expired"})
                room = None
                return ws
            if role == "phone":
                phone_id = auth.get("phoneId")
                if not isinstance(phone_id, str) or not 20 <= len(phone_id) <= 128:
                    await ws.close(code=1008, message=b"Invalid phone identity")
                    room = None
                    return ws
                if room["phone_id"] and room["phone_id"] != phone_id:
                    await send(ws, {"type": "occupied"})
                    room = None
                    return ws
                room["phone_id"] = phone_id
            previous = room[role]
            room[role] = ws
            if previous is not None and previous is not ws and not previous.closed:
                await previous.close(code=1000, message=b"Reconnected")
            await send(ws, {"type": "joined", "peer": room["phone" if role == "tv" else "tv"] is not None})
        else:
            await ws.close(code=1008, message=b"Invalid authentication")
            return ws

        peer = "phone" if role == "tv" else "tv"
        await send(room[peer], {"type": "peer", "connected": True})
        async for message in ws:
            if message.type != WSMsgType.TEXT:
                continue
            try:
                data = json.loads(message.data)
            except json.JSONDecodeError:
                await ws.close(code=1008, message=b"Invalid message")
                break
            if not isinstance(data, dict):
                await ws.close(code=1008, message=b"Invalid message")
                break
            if role == "tv" and data.get("type") == "disconnect":
                await send(room["phone"], {"type": "expired"})
                if room["phone"] is not None:
                    await room["phone"].close()
                remove_room(room)
                break
            allowed = ("state", "result") if role == "tv" else ("command", "sync")
            if data.get("type") not in allowed:
                await ws.close(code=1008, message=b"Invalid message type")
                break
            await send(room[peer], data)
    except asyncio.TimeoutError:
        await ws.close(code=1008, message=b"Authentication timeout")
    except (ConnectionError, asyncio.CancelledError):
        log.info("Connection interrupted")
    finally:
        if room and role and room.get(role) is ws:
            room[role] = None
            if role == "tv":
                room["last_tv"] = time.monotonic()
            await send(room["phone" if role == "tv" else "tv"], {"type": "peer", "connected": False})
    return ws


def create_app():
    app = web.Application(client_max_size=65536)
    app.router.add_get("/", index)
    app.router.add_get("/assets/{name}", static_file)
    app.router.add_get("/ws", socket)
    return app


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    web.run_app(create_app(), host="0.0.0.0", port=int(os.environ.get("PORT", "8080")))
