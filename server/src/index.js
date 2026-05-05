import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { config, cookieOptions } from "./config.js";
import { query, transaction } from "./db.js";
import { migrate } from "./migrations.js";
import { seedDemoData } from "./seed.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientDist = path.resolve(__dirname, "../../client/dist");
const cookieName = "taskflow_token";

const statuses = ["todo", "in_progress", "review", "done"];
const priorities = ["low", "medium", "high", "urgent"];
const projectStatuses = ["active", "completed", "archived"];
const roles = ["admin", "member"];

function appError(status, message, details) {
  const error = new Error(message);
  error.status = status;
  error.details = details;
  return error;
}

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function parseBody(schema, data) {
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    throw appError(400, "Please check the submitted fields.", parsed.error.flatten());
  }
  return parsed.data;
}

function dateOnly(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function toIso(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  return value;
}

function avatarColor(seed) {
  const colors = ["#0f766e", "#2563eb", "#c2410c", "#7c3aed", "#be123c", "#047857", "#4338ca"];
  const total = [...seed].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return colors[total % colors.length];
}

function slugKey(name) {
  const slug = name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 12);
  return slug || `PROJECT-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
}

async function uniqueProjectKey(name) {
  const base = slugKey(name);
  let key = base;
  let index = 2;
  while (true) {
    const existing = await query("SELECT 1 FROM projects WHERE project_key = $1", [key]);
    if (existing.rowCount === 0) return key;
    key = `${base.slice(0, 9)}-${index}`;
    index += 1;
  }
}

function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, config.jwtSecret, { expiresIn: "7d" });
}

function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.full_name,
    email: row.email,
    role: row.role,
    avatarColor: row.avatar_color,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at)
  };
}

function publicProject(row, extras = {}) {
  const taskCount = Number(row.task_count || 0);
  const doneTaskCount = Number(row.done_task_count || 0);
  return {
    id: row.id,
    name: row.name,
    key: row.project_key,
    description: row.description || "",
    status: row.status,
    dueDate: dateOnly(row.due_date),
    ownerId: row.owner_id,
    ownerName: row.owner_name,
    memberCount: Number(row.member_count || 0),
    taskCount,
    doneTaskCount,
    progress: taskCount ? Math.round((doneTaskCount / taskCount) * 100) : 0,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    ...extras
  };
}

function publicTask(row) {
  return {
    id: row.id,
    projectId: row.project_id,
    projectName: row.project_name,
    projectKey: row.project_key,
    title: row.title,
    description: row.description || "",
    assigneeId: row.assignee_id,
    assigneeName: row.assignee_name,
    assigneeColor: row.assignee_color,
    createdBy: row.created_by,
    creatorName: row.creator_name,
    status: row.status,
    priority: row.priority,
    dueDate: dateOnly(row.due_date),
    completedAt: toIso(row.completed_at),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at)
  };
}

async function getUserById(id) {
  const result = await query("SELECT * FROM users WHERE id = $1", [id]);
  return result.rows[0] ? publicUser(result.rows[0]) : null;
}

async function authenticate(req, _res, next) {
  const bearer = req.headers.authorization?.startsWith("Bearer ") ? req.headers.authorization.slice(7) : null;
  const token = req.cookies[cookieName] || bearer;
  if (!token) return next();

  try {
    const payload = jwt.verify(token, config.jwtSecret);
    req.user = await getUserById(payload.sub);
  } catch {
    req.user = null;
  }

  return next();
}

function requireAuth(req, _res, next) {
  if (!req.user) return next(appError(401, "Please log in to continue."));
  return next();
}

function requireAdmin(req, _res, next) {
  if (req.user?.role !== "admin") return next(appError(403, "Admin access is required."));
  return next();
}

async function projectAccess(user, projectId) {
  if (user.role === "admin") {
    const exists = await query("SELECT 1 FROM projects WHERE id = $1", [projectId]);
    return { canView: exists.rowCount > 0, canManage: exists.rowCount > 0, projectRole: "admin" };
  }

  const result = await query("SELECT role FROM project_members WHERE project_id = $1 AND user_id = $2", [projectId, user.id]);
  if (result.rowCount === 0) return { canView: false, canManage: false, projectRole: null };
  return { canView: true, canManage: result.rows[0].role === "admin", projectRole: result.rows[0].role };
}

async function ensureProjectManage(user, projectId) {
  const access = await projectAccess(user, projectId);
  if (!access.canView) throw appError(404, "Project not found.");
  if (!access.canManage) throw appError(403, "You do not have permission to manage this project.");
  return access;
}

async function ensureProjectView(user, projectId) {
  const access = await projectAccess(user, projectId);
  if (!access.canView) throw appError(404, "Project not found.");
  return access;
}

async function ensureUserExists(userId) {
  if (!userId) return null;
  const result = await query("SELECT id FROM users WHERE id = $1", [userId]);
  if (result.rowCount === 0) throw appError(400, "Selected user does not exist.");
  return userId;
}

async function ensureProjectMember(projectId, userId) {
  if (!userId) return;
  const result = await query("SELECT 1 FROM project_members WHERE project_id = $1 AND user_id = $2", [projectId, userId]);
  if (result.rowCount === 0) throw appError(400, "Assignee must be a member of this project.");
}

async function logActivity({ projectId = null, taskId = null, actorId = null, action, details = {} }) {
  await query(
    `
      INSERT INTO activity_logs (project_id, task_id, actor_id, action, details)
      VALUES ($1, $2, $3, $4, $5::jsonb)
    `,
    [projectId, taskId, actorId, action, JSON.stringify(details)]
  );
}

const optionalDate = z.preprocess((value) => (value === "" ? null : value), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional());
const uuid = z.string().uuid();

const signupSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(140).transform((value) => value.toLowerCase()),
  password: z.string().min(8).max(120)
});

const loginSchema = z.object({
  email: z.string().trim().email().transform((value) => value.toLowerCase()),
  password: z.string().min(1)
});

const projectSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(1000).optional().default(""),
  status: z.enum(projectStatuses).optional().default("active"),
  dueDate: optionalDate
});

const projectUpdateSchema = projectSchema.partial();

const memberSchema = z.object({
  userId: uuid,
  role: z.enum(roles).optional().default("member")
});

const taskSchema = z.object({
  projectId: uuid,
  title: z.string().trim().min(2).max(140),
  description: z.string().trim().max(1500).optional().default(""),
  assigneeId: uuid.nullable().optional(),
  status: z.enum(statuses).optional().default("todo"),
  priority: z.enum(priorities).optional().default("medium"),
  dueDate: optionalDate
});

const taskUpdateSchema = taskSchema.omit({ projectId: true }).partial();

const app = express();

app.set("trust proxy", 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || origin === config.clientOrigin || config.isProduction) return callback(null, true);
      return callback(null, false);
    },
    credentials: true
  })
);
app.use(morgan(config.isProduction ? "combined" : "dev"));
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 500,
    standardHeaders: true,
    legacyHeaders: false
  })
);
app.use(authenticate);

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, service: "team-task-manager", time: new Date().toISOString() });
});

app.post(
  "/api/auth/signup",
  asyncRoute(async (req, res) => {
    const body = parseBody(signupSchema, req.body);
    const countResult = await query("SELECT COUNT(*)::int AS count FROM users;");
    const role = countResult.rows[0].count === 0 ? "admin" : "member";
    const passwordHash = await bcrypt.hash(body.password, 12);

    try {
      const created = await query(
        `
          INSERT INTO users (full_name, email, password_hash, role, avatar_color)
          VALUES ($1, $2, $3, $4, $5)
          RETURNING *
        `,
        [body.name, body.email, passwordHash, role, avatarColor(body.email)]
      );
      const user = publicUser(created.rows[0]);
      const token = signToken(user);
      res.cookie(cookieName, token, cookieOptions);
      res.status(201).json({ user });
    } catch (error) {
      if (error.code === "23505") throw appError(409, "An account with this email already exists.");
      throw error;
    }
  })
);

app.post(
  "/api/auth/login",
  asyncRoute(async (req, res) => {
    const body = parseBody(loginSchema, req.body);
    const result = await query("SELECT * FROM users WHERE email = $1", [body.email]);
    const row = result.rows[0];
    if (!row) throw appError(401, "Invalid email or password.");

    const matches = await bcrypt.compare(body.password, row.password_hash);
    if (!matches) throw appError(401, "Invalid email or password.");

    const user = publicUser(row);
    const token = signToken(user);
    res.cookie(cookieName, token, cookieOptions);
    res.json({ user });
  })
);

app.post("/api/auth/logout", (_req, res) => {
  res.clearCookie(cookieName, { ...cookieOptions, maxAge: 0 });
  res.json({ ok: true });
});

app.get("/api/auth/me", requireAuth, (req, res) => {
  res.json({ user: req.user });
});

app.get(
  "/api/users",
  requireAuth,
  asyncRoute(async (_req, res) => {
    const result = await query(
      `
        SELECT id, full_name, email, role, avatar_color, created_at, updated_at
        FROM users
        ORDER BY full_name ASC
      `
    );
    res.json({ users: result.rows.map(publicUser) });
  })
);

app.patch(
  "/api/users/:id/role",
  requireAuth,
  requireAdmin,
  asyncRoute(async (req, res) => {
    const body = parseBody(z.object({ role: z.enum(roles) }), req.body);
    const target = await query("SELECT id, role FROM users WHERE id = $1", [req.params.id]);
    if (target.rowCount === 0) throw appError(404, "User not found.");

    if (target.rows[0].role === "admin" && body.role === "member") {
      const admins = await query("SELECT COUNT(*)::int AS count FROM users WHERE role = 'admin'");
      if (admins.rows[0].count <= 1) throw appError(400, "At least one admin is required.");
    }

    const updated = await query(
      `
        UPDATE users
        SET role = $1, updated_at = now()
        WHERE id = $2
        RETURNING id, full_name, email, role, avatar_color, created_at, updated_at
      `,
      [body.role, req.params.id]
    );
    res.json({ user: publicUser(updated.rows[0]) });
  })
);

app.get(
  "/api/projects",
  requireAuth,
  asyncRoute(async (req, res) => {
    const status = projectStatuses.includes(req.query.status) ? req.query.status : null;
    const result = await query(
      `
        SELECT
          p.*,
          owner.full_name AS owner_name,
          COUNT(DISTINCT pm.user_id)::int AS member_count,
          COUNT(DISTINCT t.id)::int AS task_count,
          COUNT(DISTINCT CASE WHEN t.status = 'done' THEN t.id END)::int AS done_task_count
        FROM projects p
        JOIN users owner ON owner.id = p.owner_id
        LEFT JOIN project_members pm ON pm.project_id = p.id
        LEFT JOIN tasks t ON t.project_id = p.id
        WHERE ($1::text = 'admin' OR EXISTS (
          SELECT 1 FROM project_members access
          WHERE access.project_id = p.id AND access.user_id = $2
        ))
        AND ($3::text IS NULL OR p.status = $3)
        GROUP BY p.id, owner.full_name
        ORDER BY p.updated_at DESC
      `,
      [req.user.role, req.user.id, status]
    );
    res.json({ projects: result.rows.map(publicProject) });
  })
);

app.post(
  "/api/projects",
  requireAuth,
  asyncRoute(async (req, res) => {
    const body = parseBody(projectSchema, req.body);
    const key = await uniqueProjectKey(body.name);

    const created = await transaction(async (client) => {
      const project = await client.query(
        `
          INSERT INTO projects (name, project_key, description, status, due_date, owner_id)
          VALUES ($1, $2, $3, $4, $5, $6)
          RETURNING *
        `,
        [body.name, key, body.description, body.status, body.dueDate || null, req.user.id]
      );
      await client.query(
        "INSERT INTO project_members (project_id, user_id, role) VALUES ($1, $2, 'admin')",
        [project.rows[0].id, req.user.id]
      );
      return project.rows[0];
    });

    await logActivity({ projectId: created.id, actorId: req.user.id, action: "created_project", details: { name: created.name } });
    res.status(201).json({ project: publicProject({ ...created, owner_name: req.user.name, member_count: 1, task_count: 0, done_task_count: 0 }) });
  })
);

app.get(
  "/api/projects/:id",
  requireAuth,
  asyncRoute(async (req, res) => {
    await ensureProjectView(req.user, req.params.id);

    const projectResult = await query(
      `
        SELECT
          p.*,
          owner.full_name AS owner_name,
          COUNT(DISTINCT pm.user_id)::int AS member_count,
          COUNT(DISTINCT t.id)::int AS task_count,
          COUNT(DISTINCT CASE WHEN t.status = 'done' THEN t.id END)::int AS done_task_count
        FROM projects p
        JOIN users owner ON owner.id = p.owner_id
        LEFT JOIN project_members pm ON pm.project_id = p.id
        LEFT JOIN tasks t ON t.project_id = p.id
        WHERE p.id = $1
        GROUP BY p.id, owner.full_name
      `,
      [req.params.id]
    );
    if (projectResult.rowCount === 0) throw appError(404, "Project not found.");

    const members = await query(
      `
        SELECT u.id, u.full_name, u.email, u.role AS account_role, u.avatar_color, pm.role AS project_role, pm.created_at
        FROM project_members pm
        JOIN users u ON u.id = pm.user_id
        WHERE pm.project_id = $1
        ORDER BY pm.role ASC, u.full_name ASC
      `,
      [req.params.id]
    );

    const tasks = await query(
      `
        SELECT
          t.*,
          p.name AS project_name,
          p.project_key,
          assignee.full_name AS assignee_name,
          assignee.avatar_color AS assignee_color,
          creator.full_name AS creator_name
        FROM tasks t
        JOIN projects p ON p.id = t.project_id
        LEFT JOIN users assignee ON assignee.id = t.assignee_id
        JOIN users creator ON creator.id = t.created_by
        WHERE t.project_id = $1
        ORDER BY t.updated_at DESC
      `,
      [req.params.id]
    );

    res.json({
      project: publicProject(projectResult.rows[0], {
        members: members.rows.map((member) => ({
          id: member.id,
          name: member.full_name,
          email: member.email,
          accountRole: member.account_role,
          avatarColor: member.avatar_color,
          projectRole: member.project_role,
          joinedAt: toIso(member.created_at)
        })),
        tasks: tasks.rows.map(publicTask)
      })
    });
  })
);

app.patch(
  "/api/projects/:id",
  requireAuth,
  asyncRoute(async (req, res) => {
    await ensureProjectManage(req.user, req.params.id);
    const body = parseBody(projectUpdateSchema, req.body);
    if (Object.keys(body).length === 0) throw appError(400, "Nothing to update.");

    const fields = [];
    const params = [];
    const map = {
      name: "name",
      description: "description",
      status: "status",
      dueDate: "due_date"
    };

    for (const [key, column] of Object.entries(map)) {
      if (Object.hasOwn(body, key)) {
        params.push(key === "dueDate" ? body[key] || null : body[key]);
        fields.push(`${column} = $${params.length}`);
      }
    }

    params.push(req.params.id);
    const updated = await query(
      `
        UPDATE projects
        SET ${fields.join(", ")}, updated_at = now()
        WHERE id = $${params.length}
        RETURNING *
      `,
      params
    );

    await logActivity({ projectId: req.params.id, actorId: req.user.id, action: "updated_project", details: body });
    res.json({ project: publicProject({ ...updated.rows[0], owner_name: null }) });
  })
);

app.delete(
  "/api/projects/:id",
  requireAuth,
  asyncRoute(async (req, res) => {
    await ensureProjectManage(req.user, req.params.id);
    await query("DELETE FROM projects WHERE id = $1", [req.params.id]);
    res.json({ ok: true });
  })
);

app.post(
  "/api/projects/:id/members",
  requireAuth,
  asyncRoute(async (req, res) => {
    await ensureProjectManage(req.user, req.params.id);
    const body = parseBody(memberSchema, req.body);
    await ensureUserExists(body.userId);

    const result = await query(
      `
        INSERT INTO project_members (project_id, user_id, role)
        VALUES ($1, $2, $3)
        ON CONFLICT (project_id, user_id)
        DO UPDATE SET role = EXCLUDED.role
        RETURNING *
      `,
      [req.params.id, body.userId, body.role]
    );

    await logActivity({ projectId: req.params.id, actorId: req.user.id, action: "updated_project_member", details: body });
    res.status(201).json({ member: result.rows[0] });
  })
);

app.patch(
  "/api/projects/:id/members/:userId",
  requireAuth,
  asyncRoute(async (req, res) => {
    await ensureProjectManage(req.user, req.params.id);
    const body = parseBody(z.object({ role: z.enum(roles) }), req.body);
    const owner = await query("SELECT owner_id FROM projects WHERE id = $1", [req.params.id]);
    if (owner.rows[0]?.owner_id === req.params.userId && body.role !== "admin") {
      throw appError(400, "Project owner must remain an admin.");
    }

    const result = await query(
      `
        UPDATE project_members
        SET role = $1
        WHERE project_id = $2 AND user_id = $3
        RETURNING *
      `,
      [body.role, req.params.id, req.params.userId]
    );
    if (result.rowCount === 0) throw appError(404, "Project member not found.");
    await logActivity({ projectId: req.params.id, actorId: req.user.id, action: "updated_project_member", details: { userId: req.params.userId, role: body.role } });
    res.json({ member: result.rows[0] });
  })
);

app.delete(
  "/api/projects/:id/members/:userId",
  requireAuth,
  asyncRoute(async (req, res) => {
    await ensureProjectManage(req.user, req.params.id);
    const owner = await query("SELECT owner_id FROM projects WHERE id = $1", [req.params.id]);
    if (owner.rows[0]?.owner_id === req.params.userId) throw appError(400, "Project owner cannot be removed.");

    await query("DELETE FROM project_members WHERE project_id = $1 AND user_id = $2", [req.params.id, req.params.userId]);
    await query("UPDATE tasks SET assignee_id = NULL, updated_at = now() WHERE project_id = $1 AND assignee_id = $2", [req.params.id, req.params.userId]);
    await logActivity({ projectId: req.params.id, actorId: req.user.id, action: "removed_project_member", details: { userId: req.params.userId } });
    res.json({ ok: true });
  })
);

app.get(
  "/api/tasks",
  requireAuth,
  asyncRoute(async (req, res) => {
    const params = [req.user.role, req.user.id];
    const conditions = [
      `($1::text = 'admin' OR EXISTS (
        SELECT 1 FROM project_members access
        WHERE access.project_id = t.project_id AND access.user_id = $2
      ))`
    ];

    if (req.query.projectId) {
      params.push(req.query.projectId);
      conditions.push(`t.project_id = $${params.length}`);
    }
    if (req.query.assigneeId) {
      params.push(req.query.assigneeId);
      conditions.push(`t.assignee_id = $${params.length}`);
    }
    if (statuses.includes(req.query.status)) {
      params.push(req.query.status);
      conditions.push(`t.status = $${params.length}`);
    }

    const result = await query(
      `
        SELECT
          t.*,
          p.name AS project_name,
          p.project_key,
          assignee.full_name AS assignee_name,
          assignee.avatar_color AS assignee_color,
          creator.full_name AS creator_name
        FROM tasks t
        JOIN projects p ON p.id = t.project_id
        LEFT JOIN users assignee ON assignee.id = t.assignee_id
        JOIN users creator ON creator.id = t.created_by
        WHERE ${conditions.join(" AND ")}
        ORDER BY
          CASE t.priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 ELSE 4 END,
          t.due_date NULLS LAST,
          t.updated_at DESC
      `,
      params
    );
    res.json({ tasks: result.rows.map(publicTask) });
  })
);

app.post(
  "/api/tasks",
  requireAuth,
  asyncRoute(async (req, res) => {
    const body = parseBody(taskSchema, req.body);
    const access = await ensureProjectView(req.user, body.projectId);
    await ensureUserExists(body.assigneeId);
    await ensureProjectMember(body.projectId, body.assigneeId);

    if (!access.canManage && body.assigneeId && body.assigneeId !== req.user.id) {
      throw appError(403, "Members can only assign new tasks to themselves.");
    }

    const result = await query(
      `
        INSERT INTO tasks (project_id, title, description, assignee_id, created_by, status, priority, due_date, completed_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CASE WHEN $6 = 'done' THEN now() ELSE NULL END)
        RETURNING *
      `,
      [body.projectId, body.title, body.description, body.assigneeId || null, req.user.id, body.status, body.priority, body.dueDate || null]
    );
    await logActivity({ projectId: body.projectId, taskId: result.rows[0].id, actorId: req.user.id, action: "created_task", details: { title: body.title } });
    res.status(201).json({ task: publicTask(result.rows[0]) });
  })
);

app.patch(
  "/api/tasks/:id",
  requireAuth,
  asyncRoute(async (req, res) => {
    const taskResult = await query("SELECT * FROM tasks WHERE id = $1", [req.params.id]);
    if (taskResult.rowCount === 0) throw appError(404, "Task not found.");
    const existing = taskResult.rows[0];
    const access = await ensureProjectView(req.user, existing.project_id);
    const canEditTask = access.canManage || existing.assignee_id === req.user.id || existing.created_by === req.user.id;
    if (!canEditTask) throw appError(403, "You do not have permission to update this task.");

    const body = parseBody(taskUpdateSchema, req.body);
    const allowedForMember = ["status"];
    const keys = Object.keys(body).filter((key) => access.canManage || allowedForMember.includes(key));
    if (keys.length === 0) throw appError(400, "Nothing to update.");

    if (body.assigneeId !== undefined) {
      await ensureUserExists(body.assigneeId);
      await ensureProjectMember(existing.project_id, body.assigneeId);
    }

    const columnMap = {
      title: "title",
      description: "description",
      assigneeId: "assignee_id",
      status: "status",
      priority: "priority",
      dueDate: "due_date"
    };
    const params = [];
    const fields = [];

    for (const key of keys) {
      params.push(key === "dueDate" || key === "assigneeId" ? body[key] || null : body[key]);
      fields.push(`${columnMap[key]} = $${params.length}`);
      if (key === "status") {
        fields.push(`completed_at = CASE WHEN $${params.length} = 'done' THEN COALESCE(completed_at, now()) ELSE NULL END`);
      }
    }

    params.push(req.params.id);
    const updated = await query(
      `
        UPDATE tasks
        SET ${fields.join(", ")}, updated_at = now()
        WHERE id = $${params.length}
        RETURNING *
      `,
      params
    );

    await logActivity({ projectId: existing.project_id, taskId: existing.id, actorId: req.user.id, action: "updated_task", details: body });
    res.json({ task: publicTask(updated.rows[0]) });
  })
);

app.delete(
  "/api/tasks/:id",
  requireAuth,
  asyncRoute(async (req, res) => {
    const task = await query("SELECT * FROM tasks WHERE id = $1", [req.params.id]);
    if (task.rowCount === 0) throw appError(404, "Task not found.");
    await ensureProjectManage(req.user, task.rows[0].project_id);
    await query("DELETE FROM tasks WHERE id = $1", [req.params.id]);
    await logActivity({ projectId: task.rows[0].project_id, actorId: req.user.id, action: "deleted_task", details: { title: task.rows[0].title } });
    res.json({ ok: true });
  })
);

app.get(
  "/api/dashboard",
  requireAuth,
  asyncRoute(async (req, res) => {
    const params = [req.user.role, req.user.id];
    const projectAccessWhere = `($1::text = 'admin' OR EXISTS (
      SELECT 1 FROM project_members access
      WHERE access.project_id = p.id AND access.user_id = $2
    ))`;
    const taskAccessWhere = `($1::text = 'admin' OR EXISTS (
      SELECT 1 FROM project_members access
      WHERE access.project_id = t.project_id AND access.user_id = $2
    ))`;

    const [projectSummary, taskSummary, statusCounts, priorityCounts, dueSoon, workload, projectProgress, activity] = await Promise.all([
      query(
        `
          SELECT
            COUNT(*)::int AS total_projects,
            COUNT(*) FILTER (WHERE p.status = 'active')::int AS active_projects
          FROM projects p
          WHERE ${projectAccessWhere}
        `,
        params
      ),
      query(
        `
          SELECT
            COUNT(*)::int AS total_tasks,
            COUNT(*) FILTER (WHERE t.status <> 'done')::int AS open_tasks,
            COUNT(*) FILTER (WHERE t.assignee_id = $2 AND t.status <> 'done')::int AS my_open_tasks,
            COUNT(*) FILTER (WHERE t.status = 'done')::int AS completed_tasks,
            COUNT(*) FILTER (WHERE t.due_date < CURRENT_DATE AND t.status <> 'done')::int AS overdue_tasks
          FROM tasks t
          WHERE ${taskAccessWhere}
        `,
        params
      ),
      query(
        `
          SELECT t.status, COUNT(*)::int AS count
          FROM tasks t
          WHERE ${taskAccessWhere}
          GROUP BY t.status
        `,
        params
      ),
      query(
        `
          SELECT t.priority, COUNT(*)::int AS count
          FROM tasks t
          WHERE ${taskAccessWhere} AND t.status <> 'done'
          GROUP BY t.priority
        `,
        params
      ),
      query(
        `
          SELECT
            t.*,
            p.name AS project_name,
            p.project_key,
            assignee.full_name AS assignee_name,
            assignee.avatar_color AS assignee_color,
            creator.full_name AS creator_name
          FROM tasks t
          JOIN projects p ON p.id = t.project_id
          LEFT JOIN users assignee ON assignee.id = t.assignee_id
          JOIN users creator ON creator.id = t.created_by
          WHERE ${taskAccessWhere}
            AND t.status <> 'done'
            AND t.due_date <= CURRENT_DATE + INTERVAL '7 days'
          ORDER BY t.due_date ASC NULLS LAST
          LIMIT 8
        `,
        params
      ),
      query(
        `
          SELECT u.id, u.full_name, u.avatar_color, COUNT(t.id)::int AS open_tasks
          FROM tasks t
          JOIN users u ON u.id = t.assignee_id
          WHERE ${taskAccessWhere} AND t.status <> 'done'
          GROUP BY u.id
          ORDER BY open_tasks DESC, u.full_name ASC
          LIMIT 8
        `,
        params
      ),
      query(
        `
          SELECT
            p.*,
            owner.full_name AS owner_name,
            COUNT(DISTINCT pm.user_id)::int AS member_count,
            COUNT(DISTINCT t.id)::int AS task_count,
            COUNT(DISTINCT CASE WHEN t.status = 'done' THEN t.id END)::int AS done_task_count
          FROM projects p
          JOIN users owner ON owner.id = p.owner_id
          LEFT JOIN project_members pm ON pm.project_id = p.id
          LEFT JOIN tasks t ON t.project_id = p.id
          WHERE ${projectAccessWhere} AND p.status = 'active'
          GROUP BY p.id, owner.full_name
          ORDER BY p.updated_at DESC
          LIMIT 5
        `,
        params
      ),
      query(
        `
          SELECT al.*, actor.full_name AS actor_name, p.name AS project_name, t.title AS task_title
          FROM activity_logs al
          LEFT JOIN users actor ON actor.id = al.actor_id
          LEFT JOIN projects p ON p.id = al.project_id
          LEFT JOIN tasks t ON t.id = al.task_id
          WHERE al.project_id IS NULL OR $1::text = 'admin' OR EXISTS (
            SELECT 1 FROM project_members access
            WHERE access.project_id = al.project_id AND access.user_id = $2
          )
          ORDER BY al.created_at DESC
          LIMIT 8
        `,
        params
      )
    ]);

    const statusMap = Object.fromEntries(statuses.map((status) => [status, 0]));
    for (const row of statusCounts.rows) statusMap[row.status] = Number(row.count);

    const priorityMap = Object.fromEntries(priorities.map((priority) => [priority, 0]));
    for (const row of priorityCounts.rows) priorityMap[row.priority] = Number(row.count);

    res.json({
      summary: {
        ...projectSummary.rows[0],
        ...taskSummary.rows[0]
      },
      statusCounts: statusMap,
      priorityCounts: priorityMap,
      dueSoon: dueSoon.rows.map(publicTask),
      workload: workload.rows.map((row) => ({
        id: row.id,
        name: row.full_name,
        avatarColor: row.avatar_color,
        openTasks: Number(row.open_tasks)
      })),
      projectProgress: projectProgress.rows.map(publicProject),
      activity: activity.rows.map((row) => ({
        id: row.id,
        action: row.action,
        details: row.details,
        actorName: row.actor_name,
        projectName: row.project_name,
        taskTitle: row.task_title,
        createdAt: toIso(row.created_at)
      }))
    });
  })
);

if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get("*", (_req, res) => {
    res.sendFile(path.join(clientDist, "index.html"));
  });
}

app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({
    error: err.message || "Something went wrong.",
    details: err.details || null
  });
});

await migrate();
if (config.seedDemo) {
  await seedDemoData();
}

app.listen(config.port, () => {
  console.log(`Team Task Manager API running on port ${config.port}`);
});
