# Cross-Platform Live Stream Command Center

A unified control room for managing simultaneous live streams on YouTube and TikTok with real-time chat aggregation, automated moderation, engagement tools, and comprehensive analytics.

## Features

### Unified Chat Management
- Real-time chat aggregation from YouTube and TikTok
- Single interface for reading and responding to messages
- Platform badges on each message
- Chat replay and search
- Message pinning and highlighting
- Viewer interaction history

### Automated Moderation
- Custom word/phrase blacklists
- Regex pattern matching for spam detection
- Link filtering with whitelist support
- Caps lock and emoji spam detection
- Repeat message throttling
- User timeout and ban management
- AI-powered toxicity detection (Perspective API)

### Engagement Tools
- Cross-platform polls with live results
- Q&A queue management
- Giveaway runner with eligibility rules
- Sound alerts for donations/gifts
- Chat games integration ready

### Monetization Tracking
- Real-time donation/gift aggregation
- Super Chat and TikTok gift tracking
- Top supporter leaderboard
- Goal progress tracking
- Session and lifetime earnings

### Stream Health Monitoring
- Bitrate and dropped frames tracking
- Audio level monitoring
- Multi-platform status dashboard
- Automatic alerts for issues

### Clip & Highlight Marking
- One-click moment marking during stream
- Timestamped notes for editing
- Export markers to EDL format
- AI-suggested highlights based on chat activity

### Post-Stream Analytics
- Concurrent viewer graphs
- Chat activity heatmaps
- Peak moments identification
- Engagement rate by segment
- Platform comparison metrics

## Tech Stack

### Backend
- **Runtime**: Node.js with TypeScript
- **Framework**: Express.js
- **Real-time**: Socket.IO
- **Database**: PostgreSQL
- **Cache/PubSub**: Redis
- **APIs**: YouTube Data API, TikTok Live API

### Frontend
- **Framework**: React 18 with TypeScript
- **Styling**: Tailwind CSS
- **State Management**: Zustand
- **Build Tool**: Vite
- **Charts**: Chart.js

## Prerequisites

- Node.js 18+
- PostgreSQL 14+
- Redis 6+
- YouTube API credentials
- TikTok API credentials (optional)

## Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/Taimur265/-Cross-Platform-Live-Stream-Command-Center.git
   cd -Cross-Platform-Live-Stream-Command-Center
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Set up environment variables**
   ```bash
   cp .env.example .env
   ```

   Edit `.env` with your configuration:
   - Database connection string
   - Redis connection details
   - YouTube API credentials
   - TikTok API credentials
   - JWT secret

4. **Set up the database**
   ```bash
   # Create database
   createdb stream_command_center

   # Run migrations (automatic on first server start)
   npm run db:migrate
   ```

5. **Start Redis**
   ```bash
   redis-server
   ```

6. **Start the development servers**
   ```bash
   npm run dev
   ```

   This will start:
   - Backend server on http://localhost:3001
   - Frontend dev server on http://localhost:3000

## Configuration

### YouTube API Setup

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project or select existing
3. Enable the YouTube Data API v3
4. Create OAuth 2.0 credentials
5. Add authorized redirect URI: `http://localhost:3001/api/auth/youtube/callback`
6. Copy Client ID and Secret to `.env`

### TikTok API Setup

1. Go to [TikTok Developers](https://developers.tiktok.com/)
2. Create a new app
3. Request Live Streaming API access
4. Add redirect URI: `http://localhost:3001/api/auth/tiktok/callback`
5. Copy Client Key and Secret to `.env`

### AI Moderation (Optional)

1. Go to [Perspective API](https://perspectiveapi.com/)
2. Request API access
3. Add API key to `.env`

## Project Structure

```
├── server/                 # Backend application
│   ├── src/
│   │   ├── config/        # Configuration
│   │   ├── database/      # Database setup & migrations
│   │   ├── middleware/    # Express middleware
│   │   ├── routes/        # API routes
│   │   ├── services/      # Business logic
│   │   ├── types/         # TypeScript types
│   │   ├── utils/         # Utilities
│   │   ├── websocket/     # WebSocket handlers
│   │   └── index.ts       # Entry point
│   └── package.json
│
├── client/                 # Frontend application
│   ├── src/
│   │   ├── api/           # API client
│   │   ├── components/    # React components
│   │   ├── hooks/         # Custom hooks
│   │   ├── pages/         # Page components
│   │   ├── store/         # Zustand store
│   │   ├── types/         # TypeScript types
│   │   ├── App.tsx        # Main app component
│   │   └── main.tsx       # Entry point
│   └── package.json
│
├── .env.example           # Environment template
├── package.json           # Root package.json
└── README.md
```

## API Endpoints

### Authentication
- `POST /api/auth/register` - Register new user
- `POST /api/auth/login` - Login
- `GET /api/auth/me` - Get current user
- `GET /api/auth/youtube/authorize` - Get YouTube OAuth URL
- `GET /api/auth/tiktok/authorize` - Get TikTok OAuth URL

### Streams
- `POST /api/streams/start` - Start new stream session
- `POST /api/streams/:sessionId/end` - End stream session
- `GET /api/streams/active` - Get active stream
- `GET /api/streams` - List past streams
- `GET /api/streams/:sessionId` - Get stream details

### Chat
- `GET /api/chat/:sessionId` - Get chat history
- `POST /api/chat/:sessionId/send` - Send message to platform
- `POST /api/chat/:sessionId/broadcast` - Broadcast to all platforms
- `DELETE /api/chat/:sessionId/message/:messageId` - Delete message

### Moderation
- `GET /api/moderation/rules` - List rules
- `POST /api/moderation/rules` - Create rule
- `PUT /api/moderation/rules/:ruleId` - Update rule
- `DELETE /api/moderation/rules/:ruleId` - Delete rule
- `POST /api/moderation/timeout` - Timeout user
- `POST /api/moderation/ban` - Ban user

### Engagement
- `POST /api/engagement/polls` - Create poll
- `GET /api/engagement/polls/:pollId` - Get poll results
- `POST /api/engagement/qa/start` - Start Q&A session
- `POST /api/engagement/giveaways` - Create giveaway
- `POST /api/engagement/giveaways/:giveawayId/draw` - Draw winners

### Analytics
- `GET /api/analytics/viewers/:sessionId` - Get viewer count
- `GET /api/analytics/report/:sessionId` - Get full analytics report
- `GET /api/analytics/export/:sessionId` - Export stream data

### Markers
- `POST /api/markers` - Create marker
- `GET /api/markers/:sessionId` - List markers
- `GET /api/markers/:sessionId/export/edl` - Export as EDL

## WebSocket Events

### Client to Server
- `join-session` - Join a stream session room
- `leave-session` - Leave a stream session room
- `send-message` - Send chat message

### Server to Client
- `chat-message` - New chat message
- `chat-delete` - Message deleted
- `viewer-count` - Viewer count update
- `donation` - New donation/gift
- `poll-update` - Poll created/ended
- `poll-vote` - New poll vote
- `qa-question` - New Q&A question
- `giveaway-update` - Giveaway update
- `moderation-action` - Moderation action taken
- `alert` - System alert

## Scripts

```bash
# Development
npm run dev           # Start both server and client
npm run dev:server    # Start server only
npm run dev:client    # Start client only

# Production
npm run build         # Build both server and client
npm run start         # Start production server

# Database
npm run db:migrate    # Run migrations
npm run db:seed       # Seed sample data

# Testing
npm run test          # Run all tests
npm run lint          # Lint code
```

## Deployment

### Environment Variables for Production

Make sure to set the following in production:

```env
NODE_ENV=production
DATABASE_URL=postgresql://...
REDIS_URL=redis://...
JWT_SECRET=<strong-secret>
CLIENT_URL=https://yourdomain.com
```

### Docker Deployment

```bash
# Build images
docker-compose build

# Start services
docker-compose up -d
```

## Cost Estimates

| Item | Estimated Cost |
|------|---------------|
| VPS (4GB RAM) | $40-80/month |
| Redis managed | $15-30/month |
| PostgreSQL hosting | $15-25/month |
| AI moderation API | $20-40/month |
| Push notifications | $0-10/month |
| **Total** | **$90-185/month** |

## License

MIT License - see LICENSE file for details.

## Contributing

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## Support

For issues and feature requests, please use the [GitHub Issues](https://github.com/Taimur265/-Cross-Platform-Live-Stream-Command-Center/issues) page.
