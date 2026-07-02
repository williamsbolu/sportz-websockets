import express from 'express';
import http from "http"
import { matchRouter } from './routes/matches.js';
import { attachWebsocketServer } from './ws/server.js';
import { securityMiddleware } from "./arcjet.js"
import { commentaryRouter } from './routes/commentary.js';

const PORT = Number(process.env.PORT || 8000);
const HOST = process.env.HOST || '0.0.0.0';

const app = express();
const server = http.createServer(app)

app.use(express.json());

app.get('/', (req, res) => {
  res.send('Hello from the Express server!');
});

app.use(securityMiddleware())

app.use('/matches', matchRouter);
app.use('/matches/:id/commentary', commentaryRouter);


// Initializing the websocket server
const { broadcastMatchCreated, broadcastCommentary } = attachWebsocketServer(server)

// Store the broadcast function in the application locals so it is globally accessible
app.locals.broadcastMatchCreated = broadcastMatchCreated
app.locals.broadcastCommentary = broadcastCommentary

server.listen(PORT, HOST, () => {
  const baseUrl = HOST === '0.0.0.0' ? `http://localhost:${PORT}` : `http://${HOST}:${PORT}`;

  console.log(`Server is running on ${baseUrl}`);
  console.log(`Websocket server is running on ${baseUrl.replace("http", "ws")}/ws`);
});
