import bcrypt from "bcryptjs";
import { query, transaction } from "./db.js";

const demoUsers = [
  {
    name: "Arjun Admin",
    email: "admin@taskflow.local",
    role: "admin",
    color: "#0f766e"
  },
  {
    name: "Maya Singh",
    email: "maya@taskflow.local",
    role: "member",
    color: "#2563eb"
  },
  {
    name: "Kabir Rao",
    email: "kabir@taskflow.local",
    role: "member",
    color: "#c2410c"
  },
  {
    name: "Nisha Menon",
    email: "nisha@taskflow.local",
    role: "member",
    color: "#7c3aed"
  }
];

export async function seedDemoData() {
  const existing = await query("SELECT COUNT(*)::int AS count FROM users;");
  if (existing.rows[0].count > 0) {
    return { skipped: true };
  }

  const passwordHash = await bcrypt.hash("Admin@1234", 12);

  await transaction(async (client) => {
    for (const user of demoUsers) {
      await client.query(
        `
          INSERT INTO users (full_name, email, password_hash, role, avatar_color)
          VALUES ($1, $2, $3, $4, $5)
        `,
        [user.name, user.email, passwordHash, user.role, user.color]
      );
    }

    const users = await client.query("SELECT id, email FROM users;");
    const ids = Object.fromEntries(users.rows.map((user) => [user.email, user.id]));

    const apollo = await client.query(
      `
        INSERT INTO projects (name, project_key, description, status, due_date, owner_id)
        VALUES
          ('Apollo Launch', 'APOLLO', 'Coordinate the public release workflow, content, QA, and launch readiness.', 'active', CURRENT_DATE + INTERVAL '18 days', $1)
        RETURNING id
      `,
      [ids["admin@taskflow.local"]]
    );

    const nova = await client.query(
      `
        INSERT INTO projects (name, project_key, description, status, due_date, owner_id)
        VALUES
          ('Nova Mobile', 'NOVA', 'Track the mobile team backlog across design, API integration, and release prep.', 'active', CURRENT_DATE + INTERVAL '31 days', $1)
        RETURNING id
      `,
      [ids["admin@taskflow.local"]]
    );

    for (const projectId of [apollo.rows[0].id, nova.rows[0].id]) {
      for (const user of demoUsers) {
        await client.query(
          `
            INSERT INTO project_members (project_id, user_id, role)
            VALUES ($1, $2, $3)
          `,
          [projectId, ids[user.email], user.role === "admin" ? "admin" : "member"]
        );
      }
    }

    const tasks = [
      [apollo.rows[0].id, "Finalize launch checklist", "Confirm owner, QA, and release gates for launch day.", ids["maya@taskflow.local"], "in_progress", "urgent", 2],
      [apollo.rows[0].id, "Review onboarding copy", "Check product language and remove stale screenshots.", ids["kabir@taskflow.local"], "review", "high", 4],
      [apollo.rows[0].id, "Configure analytics dashboard", "Add launch funnel and activation health cards.", ids["nisha@taskflow.local"], "todo", "medium", 7],
      [nova.rows[0].id, "Ship task filter polish", "Tighten empty states and mobile spacing.", ids["maya@taskflow.local"], "done", "medium", -1],
      [nova.rows[0].id, "API contract review", "Confirm payloads for project members and assignees.", ids["kabir@taskflow.local"], "in_progress", "high", 5],
      [nova.rows[0].id, "Release notes draft", "Prepare customer-facing release notes for the beta group.", ids["nisha@taskflow.local"], "todo", "low", 11]
    ];

    for (const [projectId, title, description, assigneeId, status, priority, offset] of tasks) {
      await client.query(
        `
          INSERT INTO tasks
            (project_id, title, description, assignee_id, created_by, status, priority, due_date, completed_at)
          VALUES
            ($1, $2, $3, $4, $5, $6, $7, CURRENT_DATE + ($8::int * INTERVAL '1 day'), CASE WHEN $6 = 'done' THEN now() ELSE NULL END)
        `,
        [projectId, title, description, assigneeId, ids["admin@taskflow.local"], status, priority, offset]
      );
    }

    await client.query(
      `
        INSERT INTO activity_logs (actor_id, action, details)
        VALUES ($1, 'seeded_workspace', '{"message": "Demo workspace created"}'::jsonb)
      `,
      [ids["admin@taskflow.local"]]
    );
  });

  return { skipped: false };
}
