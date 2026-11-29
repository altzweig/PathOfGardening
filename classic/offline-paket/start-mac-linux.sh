#!/bin/sh
# PathOfGardening offline: startet einen kleinen Webserver fuer diesen Ordner (braucht python3).
cd "$(dirname "$0")/spiel" || exit 1
PORT=8080
( sleep 1; (open "http://localhost:$PORT/" 2>/dev/null || xdg-open "http://localhost:$PORT/" 2>/dev/null) ) &
echo "PathOfGardening laeuft auf http://localhost:$PORT/  (Strg+C = beenden)"
exec python3 -m http.server "$PORT" --bind 127.0.0.1
