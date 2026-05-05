# TaskFlow - Team Task Manager

A full-stack team task manager built for the assignment with React, Express, PostgreSQL, role-based access control, project teams, task assignment, and a delivery dashboard.

## Stack

- React 19 UI bundled with Webpack and Babel
- Express REST API
- PostgreSQL with relational tables, foreign keys, indexes, and migrations
- Cookie-based JWT authentication
- Admin and member roles at account and project level
- Railway config-as-code with health check support

## Local Setup

1. Install packages:

   ```bash
   npm install
   ```

2. Create `.env` from `.env.example` and set `DATABASE_URL`.

3. Create the database if needed:

   ```sql
   CREATE DATABASE team_task_manager;
   ```

4. Run migrations and seed demo data:

   ```bash
   npm run db:migrate
   npm run db:seed
   ```

5. Build and start:

   ```bash
   npm run build
   npm start
   ```

6. Open `http://localhost:3000`.

Demo login:

- Email: `admin@taskflow.local`
- Password: `Admin@1234`

## REST API

- `POST /api/auth/signup`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `GET /api/dashboard`
- `GET /api/users`
- `PATCH /api/users/:id/role`
- `GET /api/projects`
- `POST /api/projects`
- `GET /api/projects/:id`
- `PATCH /api/projects/:id`
- `DELETE /api/projects/:id`
- `POST /api/projects/:id/members`
- `PATCH /api/projects/:id/members/:userId`
- `DELETE /api/projects/:id/members/:userId`
- `GET /api/tasks`
- `POST /api/tasks`
- `PATCH /api/tasks/:id`
- `DELETE /api/tasks/:id`

## Railway Deployment

The repository includes `railway.json`, `Procfile`, and `.railwayignore`.

Required Railway variables:

- `DATABASE_URL` from a Railway PostgreSQL service
- `JWT_SECRET` as a long random string
- `NODE_ENV=production`
- `SEED_DEMO=true` for a reviewer-ready demo workspace, or `false` for an empty production workspace

CLI flow:

```bash
npm install -g @railway/cli
railway login
railway init
railway add --service taskflow-web
railway add --database postgres
railway variable set DATABASE_URL='${{Postgres.DATABASE_URL}}' JWT_SECRET=replace-with-a-long-random-secret NODE_ENV=production SEED_DEMO=true --service taskflow-web
railway up --service taskflow-web
railway domain --service taskflow-web
```

The app exposes `/api/health` for Railway health checks. The server runs migrations on startup, then serves the React bundle and API from one web service.

If Railway says `No service linked`, either include `--service taskflow-web` as shown above or run `railway service link` and select the web service.
