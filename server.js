import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import mongoose from 'mongoose';
import cors from 'cors';

const app = express();
const server = createServer(app);

// 1. Wrap HTTP server with Socket.io and configure CORS
const io = new Server(server, {
  cors: {
    origin: 'http://localhost:5173',
    methods: ['GET', 'POST'],
    credentials: true
  }
});

// 2. Allow Vite to talk to the Node server
app.use(cors({ origin: 'http://localhost:5173' })); 
app.use(express.json());

// 3. Connect to the Local Database
mongoose.connect('mongodb://127.0.0.1:27017/time-traveler')
  .then(() => console.log('MongoDB Connected'))
  .catch(err => console.log('MongoDB Connection Error:', err));

// 4. The Strict Schema
const EventSchema = new mongoose.Schema({
  id: String,
  timestamp: Number,
  type: String,
  payload: mongoose.Schema.Types.Mixed 
});
const CanvasEvent = mongoose.model('Event', EventSchema);

// 5. Save newly generated events
app.post('/api/events', async (req, res) => {
  try {
    const events = req.body;
    if (!Array.isArray(events)) {
      return res.status(400).json({ error: 'Request body must be an array of events' });
    }
    if (events.length === 0) {
      return res.status(200).json({ inserted: 0 });
    }
    const inserted = await CanvasEvent.insertMany(events, { ordered: true });
    return res.status(201).json({ inserted: inserted.length });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// 6. The LOAD Route (Frontend fetches data on refresh)
app.get('/api/events', async (req, res) => {
  try {
    const events = await CanvasEvent.find().sort({ timestamp: 1 });
    res.status(200).json(events);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 7. Socket.io Connection Listener
io.on('connection', (socket) => {
  console.log('User connected:', socket.id);
  
  // Listen for new events from clients
  socket.on('new-event', async (eventData) => {
    console.log('Received new event:', eventData);
    
    try {
      // Save event to MongoDB for persistence
      const savedEvent = new CanvasEvent(eventData);
      await savedEvent.save();
      console.log('Saved event to MongoDB:', eventData.id);
    } catch (err) {
      console.error('Failed to save event to MongoDB:', err);
    }
    
    // Broadcast the event to ALL other connected clients instantly
    socket.broadcast.emit('new-event', eventData);
  });
  
  // Listen for cursor position updates
  socket.on('cursor-move', (cursorData) => {
    // Broadcast cursor position to all other clients
    socket.broadcast.emit('cursor-update', {
      socketId: socket.id,
      ...cursorData
    });
  });
  
  // Handle disconnection
  socket.on('disconnect', () => {
    console.log('User disconnected:', socket.id);
    
    // Notify other clients that this user left
    socket.broadcast.emit('cursor-disconnect', { socketId: socket.id });
  });
});

// 8. Start server with Socket.io
server.listen(5000, () => console.log('Server running on port 5000 with Socket.io'));