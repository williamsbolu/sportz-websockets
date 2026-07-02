import { WebSocketServer, WebSocket } from "ws";
import { wsArcjet } from "../arcjet.js";

const matchSubscribers = new Map(); // map prevents a user from subscribing to the same match more than once

const subscribe = (matchId, socket) => {
    if (!matchSubscribers.has(matchId)) {
        matchSubscribers.set(matchId, new Set());
    }

    matchSubscribers.get(matchId).add(socket);
};

const unsubscribe = (matchId, socket) => {
    const subscribers = matchSubscribers.get(matchId);

    if (!subscribers) return;

    subscribers.delete(socket);

    if (subscribers.size === 0) {
        matchSubscribers.delete(matchId);
    }
};

const cleanupSubscriptions = (socket) => {
    for (const matchId of socket.subscriptions) {
        unsubscribe(matchId, socket);
    }
};


const broadcastToMatch = (matchId, payload) => {
    const subscribers = matchSubscribers.get(matchId);

    if (!subscribers || subscribers.size === 0) return;

    for (const client of subscribers) {
        if (client.readyState !== WebSocket.OPEN) continue;

        client.send(JSON.stringify(payload));
    }
}

function handleMessage(socket, data) {
    let message;

    try {
        message = JSON.parse(data.toString());
    } catch {
        sendJson(socket, { type: 'error', message: 'Invalid JSON' });
    }

    if (message?.type === "subscribe" && Number.isInteger(message.matchId)) {
        subscribe(message.matchId, socket);
        socket.subscriptions.add(message.matchId);
        sendJson(socket, { type: 'subscribed', matchId: message.matchId });
        return;
    }

    if (message?.type === "unsubscribe" && Number.isInteger(message.matchId)) {
        unsubscribe(message.matchId, socket);
        socket.subscriptions.delete(message.matchId);
        sendJson(socket, { type: 'unsubscribed', matchId: message.matchId });
    }
}

// Helper function to safely send JSON payloads
function sendJson(socket, payload) {
    if (socket.readyState !== WebSocket.OPEN) return;

    socket.send(JSON.stringify(payload));
}

// Helper function to broadcast JSON payloads to all connected clients
function broadcastToAll(wss, payload) {
    for (const client of wss.clients) {
        if (client.readyState !== WebSocket.OPEN) continue;

        client.send(JSON.stringify(payload));
    }
}

// Attach the websocket logic to our node server, This function would receive the http server instance created by express
export function attachWebsocketServer(server) {
    const wss = new WebSocketServer({
        noServer: true,
        // Path is a string representing a websocket endpoint, only request made to ths exact path are eligible for websocket upgrade. request to other path continue to be handled by express normally.
        path: "/ws",
        maxPayload: 1024 * 1024, // (1MB) max size allowed for a single message payload in bytes
    });

    server.on("upgrade", async (req, socket, head) => {
        const { pathname } = new URL(req.url, `http://${req.headers.host}`);

        if (pathname !== "/ws") {
            return;
        }

        if (wsArcjet) {
            try {
                const decision = await wsArcjet.protect(req);

                if (decision.isDenied()) {
                    if (decision.reason.isRateLimit()) {
                        socket.write("HTTP/1.1 429 Too Many Requests\r\n\r\n");
                    } else {
                        socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
                    }
                    socket.destroy();
                    return;
                }
            } catch (e) {
                console.error("WS upgrade protection error", e);
                socket.write("HTTP/1.1 500 Internal Server Error\r\n\r\n");
                socket.destroy();
                return;
            }
        }

        wss.handleUpgrade(req, socket, head, (ws) => {
            wss.emit("connection", ws, req);
        });
    });

    wss.on("connection", async (socket, req) => {
        socket.isAlive = true;
        socket.on("pong", () => {
            socket.isAlive = true;
        });

        socket.subscriptions = new Set();

        // Send an initial message to confirm the connection is established
        sendJson(socket, { type: "Welcome" });

        socket.on("message", (data) => handleMessage(socket, data));

        socket.on("error", () => socket.terminate());

        socket.on("close", () => cleanupSubscriptions(socket));
    });

    const interval = setInterval(() => {
        wss.clients.forEach((ws) => {
            if (ws.isAlive === false) return ws.terminate();

            ws.isAlive = false;
            ws.ping();
        });
    }, 30000);

    wss.on("close", () => clearInterval(interval));

    function broadcastMatchCreated(match) {
        broadcastToAll(wss, { type: "match_created", data: match });
    }

    function broadcastCommentary(matchId, comment) {
        broadcastToMatch(matchId, { type: "commentary", data: comment });
    }

    return { broadcastMatchCreated, broadcastCommentary };
}
