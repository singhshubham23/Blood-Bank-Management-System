# Production Optimization Guide

## Build Optimizations

### Frontend Bundle Size (⚠️ WARNING: 1.45MB chunks)

**Issue**: Chunk size warning for `index-ye2mlr-b.js` (1.45MB)

**Recommended Solutions**:

#### 1. **Code Splitting Strategy** (Recommended)

Update `vite.config.js`:

```javascript
export default defineConfig({
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          "react-core": ["react", "react-dom"],
          socketio: ["socket.io-client"],
          admin: ["src/admin-pages"],
          org: ["src/organisation"],
        },
      },
    },
    chunkSizeWarningLimit: 1000, // Increase warning threshold
  },
});
```

#### 2. **Dynamic Imports for Route Components**

Replace static imports with dynamic imports in `App.jsx`:

```javascript
// Before
import AdminDashboard from "./admin-pages/AdminDashboard";

// After
const AdminDashboard = lazy(() => import("./admin-pages/AdminDashboard"));
```

#### 3. **Lazy Load Heavy Dependencies**

```javascript
// Load Maps/Location services only when needed
const NearbyHelp = lazy(() => import("./pages/NearbyHelp"));
const GlobalInventory = lazy(() => import("./pages/GlobalInventory"));
```

### Backend Optimizations

#### 1. **Database Indexing**

Add indexes for frequently queried fields in MongoDB:

```javascript
// In models or migration script
db.users.createIndex({ email: 1 }, { unique: true });
db.inventories.createIndex({ organisationId: 1, bloodType: 1 });
db.requests.createIndex({ organisationId: 1, status: 1 });
db.transactions.createIndex({ fromId: 1, toId: 1, createdAt: -1 });
```

#### 2. **Caching Strategy**

Implement Redis caching for frequently accessed data:

```typescript
// Example: Cache blood bank listings
const getCachedBloodBanks = async (lat, lng, radius) => {
  const cacheKey = `bloodbanks:${lat}:${lng}:${radius}`;
  const cached = await redis.get(cacheKey);
  if (cached) return JSON.parse(cached);

  const results = await fetchFromOverpass(lat, lng, radius);
  await redis.setex(cacheKey, 3600, JSON.stringify(results)); // Cache 1 hour
  return results;
};
```

#### 3. **API Rate Limiting**

Endpoints are already configured with `express-rate-limit`. Monitor and adjust per endpoint:

```typescript
const searchLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 30, // 30 requests per window
  message: "Too many search requests, please try again later",
});

app.use("/api/nearby", searchLimiter);
```

---

## Docker & Deployment Optimizations

### Multi-Stage Docker Build

**Recommended Dockerfile pattern** (already configured):

```dockerfile
# Stage 1: Build backend
FROM node:20-alpine AS backend-builder
WORKDIR /app/backend
COPY backend/package*.json ./
RUN npm ci --only=production
COPY backend/src ./src
RUN npm run build

# Stage 2: Runtime
FROM node:20-alpine
WORKDIR /app
COPY --from=backend-builder /app/backend/dist ./dist
COPY --from=backend-builder /app/backend/node_modules ./node_modules
EXPOSE 5000
CMD ["node", "dist/server.js"]
```

### Docker Compose Optimization

- Use `.dockerignore` to exclude unnecessary files
- Pin image versions (avoid `latest` tags)
- Use health checks for services

### Production Environment Variables

Create `.env.production`:

```env
NODE_ENV=production
PORT=5000
LOG_LEVEL=info

# Frontend
FRONTEND_URL=https://yourdomain.com

# Database
MONGO_URI=mongodb+srv://user:pass@cluster.mongodb.net/bloodbank?retryWrites=true&w=majority

# Security
JWT_SECRET=<generate-with-node: require('crypto').randomBytes(64).toString('hex')>
JWT_EXPIRES_IN=7d

# External Services
CLOUDINARY_CLOUD_NAME=<your-value>
REDIS_URL=redis://<your-redis-url>
TWILIO_ACCOUNT_SID=<your-value>

# CORS - Production domain only
ALLOWED_ORIGINS=https://yourdomain.com,https://www.yourdomain.com
```

---

## Performance Monitoring

### Backend Monitoring

1. **Log Aggregation** (Recommended)

   ```typescript
   // Use Winston or Morgan for structured logging
   app.use(
     morgan("combined", {
       stream: fs.createWriteStream("logs/access.log", { flags: "a" }),
     }),
   );
   ```

2. **Error Tracking**

   ```typescript
   // Integrate Sentry for error monitoring
   import * as Sentry from "@sentry/node";

   Sentry.init({ dsn: process.env.SENTRY_DSN });
   app.use(Sentry.Handlers.errorHandler());
   ```

3. **Request Timing**
   ```typescript
   // Add middleware to track response times
   app.use((req, res, next) => {
     const start = Date.now();
     res.on("finish", () => {
       const duration = Date.now() - start;
       console.log(
         `${req.method} ${req.path} - ${res.statusCode} - ${duration}ms`,
       );
     });
     next();
   });
   ```

### Frontend Performance

1. **Web Vitals**

   ```javascript
   // In main.jsx
   import { getCLS, getFID, getFCP, getLCP, getTTFB } from "web-vitals";

   getCLS(console.log);
   getFID(console.log);
   getFCP(console.log);
   getLCP(console.log);
   getTTFB(console.log);
   ```

2. **Bundle Analysis**
   ```bash
   npm install --save-dev vite-plugin-visualizer
   ```

---

## Database Optimization

### MongoDB Performance Tuning

1. **Connection Pooling**

   ```typescript
   const mongoUri = process.env.MONGO_URI;
   mongoose.connect(mongoUri, {
     maxPoolSize: 10,
     minPoolSize: 5,
     socketTimeoutMS: 45000,
   });
   ```

2. **Query Optimization**
   - Always use indexes for frequently queried fields
   - Use `.lean()` for read-only queries
   - Avoid fetching unnecessary fields with projection

3. **Example Optimized Query**

   ```typescript
   // Bad
   const requests = await Request.find({ organisationId: orgId });

   // Good
   const requests = await Request.find({ organisationId: orgId })
     .select("id name status priority createdAt")
     .lean()
     .exec();
   ```

---

## Security Hardening

### HTTPS/TLS

- [ ] Enable HTTPS in production
- [ ] Use valid SSL certificate (Let's Encrypt free option)
- [ ] Enforce HSTS headers via Helmet

### Environment Secrets

- [ ] Never commit `.env` files
- [ ] Use managed secrets (AWS Secrets Manager, Azure Key Vault)
- [ ] Rotate secrets regularly

### API Security

- [ ] Rate limiting (already configured)
- [ ] Input validation (express-validator configured)
- [ ] CORS properly configured for production domain
- [ ] Helmet security headers (already enabled)

### Database Security

- [ ] Enable MongoDB authentication
- [ ] Use connection string with password
- [ ] Restrict database access to app IP only
- [ ] Regular backups

---

## Deployment Checklist

```bash
# 1. Build & Test
npm run build          # Frontend
npm run build          # Backend (tsc)
npm run test           # Run tests (when available)

# 2. Verify Production .env
cat .env.production

# 3. Build Docker Image
docker build -t bloodbank:v1.0.0 .

# 4. Push to Registry (Docker Hub, ECR, etc.)
docker push youregistry/bloodbank:v1.0.0

# 5. Deploy
# Using Docker Compose
docker-compose -f docker-compose.prod.yml up -d

# 6. Verify Health
curl https://api.yourdomain.com/health
curl https://yourdomain.com

# 7. Monitor
docker logs -f <container-id>
tail -f logs/access.log
```

---

## Cost Optimization

1. **Database**: Use MongoDB Atlas free tier or shared clusters for non-critical data
2. **CDN**: Use Cloudflare free tier for frontend assets
3. **Container Registry**: Use GitHub Container Registry (free)
4. **Monitoring**: Use free tiers of DataDog, New Relic, or Sentry
5. **Mail**: Use SendGrid free tier or similar

---

## Next Steps

1. ✅ Implement code splitting in frontend
2. ✅ Set up database indexes
3. ✅ Configure production environment variables
4. ✅ Enable monitoring and logging
5. ✅ Set up backup strategy for MongoDB
6. ✅ Configure CI/CD pipeline (GitHub Actions, etc.)
7. ✅ Load testing with tools like Apache JMeter or K6

---

**Status**: Production-ready with optimization recommendations
