import express from 'express';
import http from "http"
import { matchRouter } from './routes/matches.js';
import { attachWebsocketServer } from './ws/server.js';
import { securityMiddleware } from "./arcjet.js"

const PORT = Number(process.env.PORT || 8000);
const HOST = process.env.HOST || '0.0.0.0';

const app = express();
const server = http.createServer(app)

app.use(express.json());

app.get('/', (req, res) => {
  res.send('Hello from the Express server!');
});


app.use('/matches', matchRouter);

app.use(securityMiddleware())

// Initializing the websocket server
const { broadcastMatchCreated } = attachWebsocketServer(server)

// Store the broadcast function in the application locals so it is globally accessible
app.locals.broadcastMatchCreated = broadcastMatchCreated

server.listen(PORT, HOST, () => {
  const baseUrl = HOST === '0.0.0.0' ? `http://localhost:${PORT}` : `http://${HOST}:${PORT}`;

  console.log(`Server is running on ${baseUrl}`);
  console.log(`Websocket server is running on ${baseUrl.replace("http", "ws")}/ws`);
});
