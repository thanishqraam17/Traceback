# Neon-themed Real-time Collaborative Whiteboard

A high-performance real-time drawing suite with neon glow effects and event-history scrubbing. Built with the MERN stack and Socket.io for seamless multi-user collaboration.

## 🎨 Features

- **Real-time Collaboration**: Multiple users can draw simultaneously with live cursor tracking
- **Neon Glow Effects**: Shapes feature intense glow effects on a deep matte black background
- **Time Travel**: Scrub through the entire drawing history with the timeline slider
- **Shape Tools**: Rectangle, Circle, Pencil (freehand), and Eraser tools
- **Color Palette**: 9 vibrant colors with neon glow styling
- **Persistent Storage**: Drawing events saved to MongoDB with automatic sync
- **Full-screen Canvas**: Immersive drawing experience with floating UI controls

## 🏗️ Architecture

### MERN Stack

- **MongoDB**: Stores drawing events and history
- **Express.js**: REST API for event persistence
- **React**: Frontend with TypeScript for type safety
- **Node.js**: Backend server with Socket.io integration

### Real-time Socket.io Integration

The application uses Socket.io for real-time communication between clients:

- **Event Broadcasting**: When a user draws, the shape data is immediately broadcast to all connected clients
- **Cursor Tracking**: Live cursor positions are shared across all users
- **Connection Management**: Handles user joins, leaves, and disconnections gracefully
- **Event Synchronization**: Ensures all clients have the same drawing state

### Time Travel History Feature

The "Time Travel" feature allows users to scrub through the entire drawing history:

- **Event Log**: Every drawing action (ADD_SHAPE, UPDATE_SHAPE, DELETE_SHAPE) is logged
- **Timeline Slider**: Users can drag the slider to view any point in the drawing history
- **State Replay**: The canvas reconstructs the drawing state by replaying events up to the selected point
- **Auto-Advance**: When drawing while viewing history, the timeline automatically advances to the latest state

## 🚀 Getting Started

### Prerequisites

- Node.js (v18 or higher)
- MongoDB (local installation or MongoDB Atlas account)
- npm or yarn

### Installation

1. Clone the repository:
```bash
git clone <your-repo-url>
cd time-traveler
```

2. Install dependencies:
```bash
npm install
```

3. Set up MongoDB connection:

**Option A: Local MongoDB**
```bash
# Make sure MongoDB is running locally
mongod
```

**Option B: MongoDB Atlas**
1. Create a free account at [MongoDB Atlas](https://www.mongodb.com/cloud/atlas)
2. Create a new cluster
3. Get your connection string (format: `mongodb+srv://<username>:<password>@<cluster>.mongodb.net/<database>`)
4. Replace the connection string in `server.js`:
```javascript
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/time-traveler';
```

4. Set environment variable (recommended):
```bash
# Create .env file
echo "MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/time-traveler" > .env
```

4. Start the development server:
```bash
# Terminal 1: Start backend server
npm run server

# Terminal 2: Start frontend dev server
npm run dev
```

5. Open your browser to `http://localhost:5174`

## 📁 Project Structure

```
time-traveler/
├── src/
│   ├── components/
│   │   ├── drawing-canvas.tsx    # Konva canvas component
│   │   ├── floating-dock.tsx     # Tool and color palette
│   │   └── time-travel-slider.tsx # Timeline slider
│   ├── App.tsx                   # Main application with state management
│   ├── main.tsx                  # React entry point
│   └── index.css                 # Global styles
├── server.js                     # Express + Socket.io backend
├── package.json                  # Dependencies
└── README.md                     # This file
```

## 🔧 Technology Stack

### Frontend
- **React 18** with TypeScript
- **Vite** for fast development and building
- **React-Konva** for 2D canvas rendering
- **Lucide-React** for UI icons
- **Tailwind CSS** for styling (via CDN or installed)

### Backend
- **Express.js** for REST API
- **Socket.io** for real-time WebSocket communication
- **MongoDB** with Mongoose for data persistence
- **CORS** enabled for cross-origin requests

### Key Libraries
- `uuid` for unique event and shape IDs
- `lodash` for debouncing server sync operations
- `socket.io-client` for frontend WebSocket connection

## 🎯 Usage

### Drawing
1. Select a tool from the floating dock (Pencil, Rectangle, Circle, Eraser)
2. Choose a color from the color palette
3. Draw on the canvas - shapes will appear with neon glow effects
4. All changes are immediately synced to other connected users

### Time Travel
1. Use the timeline slider at the top to scrub through drawing history
2. The canvas will show the drawing state at that point in time
3. To draw from a historical point, simply start drawing - the timeline will auto-advance

### Collaboration
1. Share the application URL with team members
2. Each user will see live cursors of others
3. Drawing changes appear in real-time for all users

## 🌐 API Endpoints

### Events API
- **GET** `/api/events` - Retrieve all drawing events
- **POST** `/api/events` - Save new drawing events

### Socket.io Events
- `new-event` - Broadcast new drawing events to all clients
- `cursor-update` - Share cursor position
- `cursor-disconnect` - Handle user disconnection

## 🔒 Environment Variables

Create a `.env` file in the root directory:

```env
MONGODB_URI=mongodb://localhost:27017/time-traveler
PORT=5000
```

## 📝 License

MIT License - feel free to use this project for your own purposes.

## 🤝 Contributing

Contributions are welcome! Please feel free to submit a Pull Request.
