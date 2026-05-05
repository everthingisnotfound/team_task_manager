import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Plus,
  Save,
  Search,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X
} from "lucide-react";
import { api } from "./api.js";

const statusMeta = {
  todo: { label: "To do", tone: "slate" },
  in_progress: { label: "In progress", tone: "blue" },
  review: { label: "Review", tone: "amber" },
  done: { label: "Done", tone: "green" }
};

const priorityMeta = {
  low: { label: "Low", tone: "slate" },
  medium: { label: "Medium", tone: "blue" },
  high: { label: "High", tone: "amber" },
  urgent: { label: "Urgent", tone: "red" }
};

const navItems = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "projects", label: "Projects", icon: FolderKanban },
  { id: "tasks", label: "Tasks", icon: ClipboardList },
  { id: "team", label: "Team", icon: Users }
];

function formatDate(value) {
  if (!value) return "No date";
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(new Date(`${value}T00:00:00`));
}

function formatShortDate(value) {
  if (!value) return "Open";
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(new Date(`${value}T00:00:00`));
}

function isOverdue(task) {
  if (!task.dueDate || task.status === "done") return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return new Date(`${task.dueDate}T00:00:00`) < today;
}

function cx(...parts) {
  return parts.filter(Boolean).join(" ");
}

function userInitials(name = "") {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

function canManageProject(project, user) {
  if (!project || !user) return false;
  if (user.role === "admin") return true;
  const member = project.members?.find((item) => item.id === user.id);
  return member?.projectRole === "admin";
}

function EmptyState({ icon: Icon, title, text, action }) {
  return (
    <div className="empty-state">
      <Icon size={28} />
      <h3>{title}</h3>
      <p>{text}</p>
      {action}
    </div>
  );
}

function Avatar({ name, color }) {
  return (
    <span className="avatar" style={{ background: color || "#475569" }}>
      {userInitials(name)}
    </span>
  );
}

function Pill({ children, tone = "slate" }) {
  return <span className={cx("pill", `pill-${tone}`)}>{children}</span>;
}

function IconButton({ title, children, className, ...props }) {
  return (
    <button className={cx("icon-button", className)} type="button" title={title} aria-label={title} {...props}>
      {children}
    </button>
  );
}

function Modal({ title, children, onClose }) {
  return (
    <div className="modal-backdrop" role="presentation">
      <section className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-header">
          <h2>{title}</h2>
          <IconButton title="Close" onClick={onClose}>
            <X size={18} />
          </IconButton>
        </div>
        {children}
      </section>
    </div>
  );
}

function AuthScreen({ onAuth }) {
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ name: "", email: "admin@taskflow.local", password: "Admin@1234" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const payload =
        mode === "signup"
          ? { name: form.name, email: form.email, password: form.password }
          : { email: form.email, password: form.password };
      const result = await api(`/api/auth/${mode}`, { method: "POST", body: payload });
      onAuth(result.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-panel">
        <div className="brand-mark">TF</div>
        <div>
          <p className="eyebrow">TaskFlow Workspace</p>
          <h1>Team delivery, clearly owned.</h1>
          <p className="auth-copy">Projects, assignees, roles, due dates, and progress all in one focused work surface.</p>
        </div>
      </section>

      <section className="auth-card">
        <div className="segmented">
          <button className={mode === "login" ? "active" : ""} type="button" onClick={() => setMode("login")}>
            Login
          </button>
          <button className={mode === "signup" ? "active" : ""} type="button" onClick={() => setMode("signup")}>
            Signup
          </button>
        </div>

        <form className="form-stack" onSubmit={submit}>
          {mode === "signup" && (
            <label>
              Name
              <input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Your full name" required />
            </label>
          )}
          <label>
            Email
            <input value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} type="email" required />
          </label>
          <label>
            Password
            <input value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} type="password" minLength={8} required />
          </label>
          {error && <div className="form-error">{error}</div>}
          <button className="primary-button" disabled={busy} type="submit">
            <Shield size={17} />
            {busy ? "Working..." : mode === "login" ? "Login" : "Create account"}
          </button>
        </form>
        <p className="demo-note">Demo: admin@taskflow.local / Admin@1234</p>
      </section>
    </main>
  );
}

function Sidebar({ view, setView, user, onLogout }) {
  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <div className="brand-mark compact">TF</div>
        <div>
          <strong>TaskFlow</strong>
          <span>{user.role === "admin" ? "Admin" : "Member"}</span>
        </div>
      </div>

      <nav className="nav-list">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <button className={view === item.id ? "active" : ""} type="button" key={item.id} onClick={() => setView(item.id)}>
              <Icon size={18} />
              {item.label}
            </button>
          );
        })}
      </nav>

      <div className="sidebar-user">
        <Avatar name={user.name} color={user.avatarColor} />
        <div>
          <strong>{user.name}</strong>
          <span>{user.email}</span>
        </div>
        <IconButton title="Logout" onClick={onLogout}>
          <LogOut size={18} />
        </IconButton>
      </div>
    </aside>
  );
}

function Topbar({ title, subtitle, onCreateProject, onCreateTask, refreshing }) {
  return (
    <header className="topbar">
      <div>
        <p className="eyebrow">{refreshing ? "Syncing" : "Workspace"}</p>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      <div className="topbar-actions">
        <button className="ghost-button" type="button" onClick={onCreateTask}>
          <Plus size={17} />
          Task
        </button>
        <button className="primary-button" type="button" onClick={onCreateProject}>
          <FolderKanban size={17} />
          Project
        </button>
      </div>
    </header>
  );
}

function Dashboard({ dashboard, tasks }) {
  const summary = dashboard?.summary || {};
  const statusTotal = Object.values(dashboard?.statusCounts || {}).reduce((sum, value) => sum + Number(value), 0) || 1;
  const completion = summary.total_tasks ? Math.round((Number(summary.completed_tasks || 0) / Number(summary.total_tasks)) * 100) : 0;

  const cards = [
    { label: "Active projects", value: summary.active_projects || 0, icon: FolderKanban, tone: "teal" },
    { label: "My open tasks", value: summary.my_open_tasks || 0, icon: ClipboardList, tone: "blue" },
    { label: "Overdue", value: summary.overdue_tasks || 0, icon: AlertTriangle, tone: "red" },
    { label: "Completion", value: `${completion}%`, icon: CheckCircle2, tone: "green" }
  ];

  return (
    <div className="dashboard-grid">
      <section className="metric-grid">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <article className={cx("metric-card", `metric-${card.tone}`)} key={card.label}>
              <Icon size={22} />
              <span>{card.label}</span>
              <strong>{card.value}</strong>
            </article>
          );
        })}
      </section>

      <section className="panel span-2">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">Status</p>
            <h2>Task flow</h2>
          </div>
        </div>
        <div className="status-bars">
          {Object.entries(statusMeta).map(([status, meta]) => {
            const value = Number(dashboard?.statusCounts?.[status] || 0);
            return (
              <div className="status-row" key={status}>
                <div>
                  <span>{meta.label}</span>
                  <strong>{value}</strong>
                </div>
                <div className="bar-track">
                  <span className={cx("bar-fill", `fill-${meta.tone}`)} style={{ width: `${Math.max((value / statusTotal) * 100, value ? 6 : 0)}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">Attention</p>
            <h2>Due soon</h2>
          </div>
        </div>
        <div className="stack-list">
          {(dashboard?.dueSoon || []).length === 0 ? (
            <EmptyState icon={Calendar} title="Nothing urgent" text="No open task is due in the next seven days." />
          ) : (
            dashboard.dueSoon.map((task) => <TaskListItem task={task} key={task.id} compact />)
          )}
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">Load</p>
            <h2>Open work</h2>
          </div>
        </div>
        <div className="workload-list">
          {(dashboard?.workload || []).map((person) => (
            <div className="workload-row" key={person.id}>
              <Avatar name={person.name} color={person.avatarColor} />
              <span>{person.name}</span>
              <strong>{person.openTasks}</strong>
            </div>
          ))}
          {(dashboard?.workload || []).length === 0 && <EmptyState icon={Users} title="No assigned load" text="Open tasks are not assigned yet." />}
        </div>
      </section>

      <section className="panel span-2">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">Progress</p>
            <h2>Active projects</h2>
          </div>
        </div>
        <div className="project-progress-list">
          {(dashboard?.projectProgress || []).map((project) => (
            <article className="progress-item" key={project.id}>
              <div>
                <strong>{project.name}</strong>
                <span>{project.key}</span>
              </div>
              <div className="progress-line">
                <span style={{ width: `${project.progress}%` }} />
              </div>
              <b>{project.progress}%</b>
            </article>
          ))}
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">Risk</p>
            <h2>Overdue tasks</h2>
          </div>
        </div>
        <div className="stack-list">
          {tasks.filter(isOverdue).slice(0, 5).map((task) => (
            <TaskListItem task={task} key={task.id} compact />
          ))}
          {tasks.filter(isOverdue).length === 0 && <EmptyState icon={CheckCircle2} title="Clear" text="No open task is past its due date." />}
        </div>
      </section>
    </div>
  );
}

function ProjectsView({ projects, selectedProjectId, setSelectedProjectId, projectDetail, users, user, onOpenProject, onOpenTask, onOpenMember, onDeleteProject, onUpdateMemberRole, onRemoveMember, onUpdateTaskStatus }) {
  const selected = projectDetail || projects.find((project) => project.id === selectedProjectId);
  const canManage = canManageProject(projectDetail, user);

  return (
    <div className="projects-layout">
      <section className="project-list">
        <div className="section-heading">
          <h2>Projects</h2>
          <button className="primary-button small" type="button" onClick={() => onOpenProject()}>
            <Plus size={16} />
            New
          </button>
        </div>
        <div className="project-list-scroll">
          {projects.map((project) => (
            <button className={cx("project-list-item", selectedProjectId === project.id && "active")} type="button" key={project.id} onClick={() => setSelectedProjectId(project.id)}>
              <div>
                <strong>{project.name}</strong>
                <span>{project.key} · {project.memberCount} members</span>
              </div>
              <ChevronRight size={17} />
            </button>
          ))}
          {projects.length === 0 && <EmptyState icon={FolderKanban} title="No projects" text="Create the first project to begin." />}
        </div>
      </section>

      <section className="project-detail">
        {!selected ? (
          <EmptyState icon={FolderKanban} title="Select a project" text="Project details will appear here." />
        ) : (
          <>
            <div className="detail-header">
              <div>
                <p className="eyebrow">{selected.key}</p>
                <h2>{selected.name}</h2>
                <p>{selected.description || "No description"}</p>
              </div>
              <div className="detail-actions">
                {canManage && (
                  <>
                    <button className="ghost-button" type="button" onClick={() => onOpenProject(selected)}>
                      <Save size={16} />
                      Edit
                    </button>
                    <IconButton title="Delete project" className="danger" onClick={() => onDeleteProject(selected.id)}>
                      <Trash2 size={17} />
                    </IconButton>
                  </>
                )}
              </div>
            </div>

            <div className="detail-stats">
              <div>
                <span>Progress</span>
                <strong>{selected.progress}%</strong>
              </div>
              <div>
                <span>Tasks</span>
                <strong>{selected.taskCount}</strong>
              </div>
              <div>
                <span>Due</span>
                <strong>{formatShortDate(selected.dueDate)}</strong>
              </div>
              <div>
                <span>Status</span>
                <strong>{selected.status}</strong>
              </div>
            </div>

            <div className="two-column">
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <p className="eyebrow">Team</p>
                    <h2>Members</h2>
                  </div>
                  {canManage && (
                    <button className="ghost-button small" type="button" onClick={() => onOpenMember(selected)}>
                      <UserPlus size={16} />
                      Add
                    </button>
                  )}
                </div>
                <div className="member-list">
                  {(projectDetail?.members || []).map((member) => (
                    <div className="member-row" key={member.id}>
                      <Avatar name={member.name} color={member.avatarColor} />
                      <div>
                        <strong>{member.name}</strong>
                        <span>{member.email}</span>
                      </div>
                      {canManage ? (
                        <select value={member.projectRole} onChange={(event) => onUpdateMemberRole(selected.id, member.id, event.target.value)}>
                          <option value="admin">Admin</option>
                          <option value="member">Member</option>
                        </select>
                      ) : (
                        <Pill tone={member.projectRole === "admin" ? "green" : "slate"}>{member.projectRole}</Pill>
                      )}
                      {canManage && selected.ownerId !== member.id && (
                        <IconButton title="Remove member" onClick={() => onRemoveMember(selected.id, member.id)}>
                          <X size={15} />
                        </IconButton>
                      )}
                    </div>
                  ))}
                </div>
              </section>

              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <p className="eyebrow">Work</p>
                    <h2>Project tasks</h2>
                  </div>
                  <button className="ghost-button small" type="button" onClick={() => onOpenTask({ projectId: selected.id })}>
                    <Plus size={16} />
                    Add
                  </button>
                </div>
                <div className="stack-list">
                  {(projectDetail?.tasks || []).slice(0, 7).map((task) => (
                    <TaskListItem task={task} key={task.id} onUpdateStatus={onUpdateTaskStatus} />
                  ))}
                  {(projectDetail?.tasks || []).length === 0 && <EmptyState icon={ClipboardList} title="No tasks yet" text="Create a task and assign it to a team member." />}
                </div>
              </section>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function TasksView({ tasks, projects, users, onOpenTask, onUpdateTaskStatus }) {
  const [queryText, setQueryText] = useState("");
  const [projectFilter, setProjectFilter] = useState("all");
  const [assigneeFilter, setAssigneeFilter] = useState("all");

  const filteredTasks = tasks.filter((task) => {
    const queryMatches = `${task.title} ${task.description} ${task.projectName} ${task.assigneeName || ""}`.toLowerCase().includes(queryText.toLowerCase());
    const projectMatches = projectFilter === "all" || task.projectId === projectFilter;
    const assigneeMatches = assigneeFilter === "all" || task.assigneeId === assigneeFilter;
    return queryMatches && projectMatches && assigneeMatches;
  });

  return (
    <div className="tasks-view">
      <section className="toolbar">
        <div className="search-box">
          <Search size={17} />
          <input value={queryText} onChange={(event) => setQueryText(event.target.value)} placeholder="Search tasks" />
        </div>
        <select value={projectFilter} onChange={(event) => setProjectFilter(event.target.value)}>
          <option value="all">All projects</option>
          {projects.map((project) => (
            <option value={project.id} key={project.id}>
              {project.name}
            </option>
          ))}
        </select>
        <select value={assigneeFilter} onChange={(event) => setAssigneeFilter(event.target.value)}>
          <option value="all">All assignees</option>
          {users.map((person) => (
            <option value={person.id} key={person.id}>
              {person.name}
            </option>
          ))}
        </select>
        <button className="primary-button" type="button" onClick={() => onOpenTask({})}>
          <Plus size={17} />
          Task
        </button>
      </section>

      <section className="kanban">
        {Object.entries(statusMeta).map(([status, meta]) => (
          <div className="kanban-column" key={status}>
            <div className="kanban-heading">
              <h2>{meta.label}</h2>
              <span>{filteredTasks.filter((task) => task.status === status).length}</span>
            </div>
            <div className="kanban-stack">
              {filteredTasks
                .filter((task) => task.status === status)
                .map((task) => (
                  <TaskCard task={task} key={task.id} onUpdateStatus={onUpdateTaskStatus} />
                ))}
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}

function TeamView({ users, user, onUpdateUserRole }) {
  return (
    <section className="panel full-panel">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">People</p>
          <h2>Team directory</h2>
        </div>
      </div>
      <div className="team-table">
        {users.map((person) => (
          <div className="team-row" key={person.id}>
            <Avatar name={person.name} color={person.avatarColor} />
            <div>
              <strong>{person.name}</strong>
              <span>{person.email}</span>
            </div>
            <Pill tone={person.role === "admin" ? "green" : "slate"}>{person.role}</Pill>
            {user.role === "admin" ? (
              <select value={person.role} onChange={(event) => onUpdateUserRole(person.id, event.target.value)}>
                <option value="admin">Admin</option>
                <option value="member">Member</option>
              </select>
            ) : (
              <span className="muted">Account role</span>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

function TaskListItem({ task, compact = false, onUpdateStatus }) {
  return (
    <article className={cx("task-list-item", compact && "compact", isOverdue(task) && "overdue")}>
      <div>
        <strong>{task.title}</strong>
        <span>
          {task.projectName || "Project"} · {task.assigneeName || "Unassigned"}
        </span>
      </div>
      <div className="task-row-meta">
        <Pill tone={priorityMeta[task.priority]?.tone}>{priorityMeta[task.priority]?.label}</Pill>
        <span>{formatShortDate(task.dueDate)}</span>
        {onUpdateStatus && (
          <select value={task.status} onChange={(event) => onUpdateStatus(task.id, event.target.value)}>
            {Object.entries(statusMeta).map(([value, meta]) => (
              <option value={value} key={value}>
                {meta.label}
              </option>
            ))}
          </select>
        )}
      </div>
    </article>
  );
}

function TaskCard({ task, onUpdateStatus }) {
  return (
    <article className={cx("task-card", isOverdue(task) && "overdue")}>
      <div className="task-card-top">
        <Pill tone={priorityMeta[task.priority]?.tone}>{priorityMeta[task.priority]?.label}</Pill>
        <span>{task.projectKey}</span>
      </div>
      <h3>{task.title}</h3>
      <p>{task.description || "No description"}</p>
      <div className="task-card-footer">
        <div className="assignee">
          <Avatar name={task.assigneeName || "Open"} color={task.assigneeColor} />
          <span>{task.assigneeName || "Unassigned"}</span>
        </div>
        <span className={isOverdue(task) ? "date overdue-text" : "date"}>{formatShortDate(task.dueDate)}</span>
      </div>
      <select value={task.status} onChange={(event) => onUpdateStatus(task.id, event.target.value)}>
        {Object.entries(statusMeta).map(([value, meta]) => (
          <option value={value} key={value}>
            {meta.label}
          </option>
        ))}
      </select>
    </article>
  );
}

function ProjectForm({ initialProject, onSubmit, onCancel }) {
  const [form, setForm] = useState({
    name: initialProject?.name || "",
    description: initialProject?.description || "",
    status: initialProject?.status || "active",
    dueDate: initialProject?.dueDate || ""
  });

  return (
    <form
      className="form-stack"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(form);
      }}
    >
      <label>
        Name
        <input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
      </label>
      <label>
        Description
        <textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} rows={4} />
      </label>
      <div className="form-grid">
        <label>
          Status
          <select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>
            <option value="active">Active</option>
            <option value="completed">Completed</option>
            <option value="archived">Archived</option>
          </select>
        </label>
        <label>
          Due date
          <input value={form.dueDate || ""} onChange={(event) => setForm({ ...form, dueDate: event.target.value })} type="date" />
        </label>
      </div>
      <div className="form-actions">
        <button className="ghost-button" type="button" onClick={onCancel}>
          Cancel
        </button>
        <button className="primary-button" type="submit">
          <Save size={17} />
          Save
        </button>
      </div>
    </form>
  );
}

function TaskForm({ projects, users, projectDetail, initialProjectId, onSubmit, onCancel }) {
  const [form, setForm] = useState({
    projectId: initialProjectId || projects[0]?.id || "",
    title: "",
    description: "",
    assigneeId: "",
    status: "todo",
    priority: "medium",
    dueDate: ""
  });

  const assigneeOptions = projectDetail?.id === form.projectId && projectDetail.members?.length ? projectDetail.members : users;

  return (
    <form
      className="form-stack"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit({ ...form, assigneeId: form.assigneeId || null });
      }}
    >
      <label>
        Project
        <select value={form.projectId} onChange={(event) => setForm({ ...form, projectId: event.target.value })} required>
          {projects.map((project) => (
            <option value={project.id} key={project.id}>
              {project.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Title
        <input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required />
      </label>
      <label>
        Description
        <textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} rows={3} />
      </label>
      <div className="form-grid">
        <label>
          Assignee
          <select value={form.assigneeId} onChange={(event) => setForm({ ...form, assigneeId: event.target.value })}>
            <option value="">Unassigned</option>
            {assigneeOptions.map((person) => (
              <option value={person.id} key={person.id}>
                {person.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Priority
          <select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })}>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>
        </label>
        <label>
          Status
          <select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>
            <option value="todo">To do</option>
            <option value="in_progress">In progress</option>
            <option value="review">Review</option>
            <option value="done">Done</option>
          </select>
        </label>
        <label>
          Due date
          <input value={form.dueDate} onChange={(event) => setForm({ ...form, dueDate: event.target.value })} type="date" />
        </label>
      </div>
      <div className="form-actions">
        <button className="ghost-button" type="button" onClick={onCancel}>
          Cancel
        </button>
        <button className="primary-button" type="submit">
          <Save size={17} />
          Save
        </button>
      </div>
    </form>
  );
}

function MemberForm({ users, project, onSubmit, onCancel }) {
  const existing = new Set(project?.members?.map((member) => member.id) || []);
  const candidates = users.filter((person) => !existing.has(person.id));
  const [form, setForm] = useState({ userId: candidates[0]?.id || "", role: "member" });

  return (
    <form
      className="form-stack"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(form);
      }}
    >
      <label>
        User
        <select value={form.userId} onChange={(event) => setForm({ ...form, userId: event.target.value })} required>
          {candidates.map((person) => (
            <option value={person.id} key={person.id}>
              {person.name} · {person.email}
            </option>
          ))}
        </select>
      </label>
      <label>
        Role
        <select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}>
          <option value="member">Member</option>
          <option value="admin">Admin</option>
        </select>
      </label>
      {candidates.length === 0 && <div className="form-error">Everyone is already on this project.</div>}
      <div className="form-actions">
        <button className="ghost-button" type="button" onClick={onCancel}>
          Cancel
        </button>
        <button className="primary-button" type="submit" disabled={candidates.length === 0}>
          <UserPlus size={17} />
          Add
        </button>
      </div>
    </form>
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [view, setView] = useState("dashboard");
  const [workspace, setWorkspace] = useState({ dashboard: null, projects: [], tasks: [], users: [] });
  const [selectedProjectId, setSelectedProjectId] = useState(null);
  const [projectDetail, setProjectDetail] = useState(null);
  const [modal, setModal] = useState(null);
  const [toast, setToast] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const pageTitle = useMemo(() => navItems.find((item) => item.id === view)?.label || "Dashboard", [view]);
  const pageSubtitle = {
    dashboard: "A quick read on delivery health, blockers, and ownership.",
    projects: "Manage project scope, members, roles, and task progress.",
    tasks: "Track every assignment from intake through done.",
    team: "Keep account roles and team visibility tidy."
  }[view];

  async function refreshWorkspace(nextSelectedId = selectedProjectId) {
    if (!user) return;
    setRefreshing(true);
    try {
      const [dashboard, projects, tasks, users] = await Promise.all([api("/api/dashboard"), api("/api/projects"), api("/api/tasks"), api("/api/users")]);
      setWorkspace({ dashboard, projects: projects.projects, tasks: tasks.tasks, users: users.users });
      const stillSelected = projects.projects.find((project) => project.id === nextSelectedId);
      const next = stillSelected?.id || projects.projects[0]?.id || null;
      setSelectedProjectId(next);
    } catch (error) {
      showToast(error.message);
      if (error.status === 401) setUser(null);
    } finally {
      setRefreshing(false);
    }
  }

  async function refreshProjectDetail(id = selectedProjectId) {
    if (!id || !user) {
      setProjectDetail(null);
      return;
    }
    try {
      const result = await api(`/api/projects/${id}`);
      setProjectDetail(result.project);
    } catch (error) {
      setProjectDetail(null);
      showToast(error.message);
    }
  }

  function showToast(message) {
    setToast(message);
    window.setTimeout(() => setToast(""), 3200);
  }

  async function runAction(action, success) {
    try {
      await action();
      await refreshWorkspace();
      await refreshProjectDetail();
      setModal(null);
      if (success) showToast(success);
    } catch (error) {
      showToast(error.message);
    }
  }

  useEffect(() => {
    api("/api/auth/me")
      .then((result) => setUser(result.user))
      .catch(() => setUser(null))
      .finally(() => setAuthLoading(false));
  }, []);

  useEffect(() => {
    if (user) refreshWorkspace();
  }, [user]);

  useEffect(() => {
    refreshProjectDetail(selectedProjectId);
  }, [selectedProjectId, user]);

  async function logout() {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    setUser(null);
    setWorkspace({ dashboard: null, projects: [], tasks: [], users: [] });
  }

  if (authLoading) {
    return (
      <main className="loading-shell">
        <div className="brand-mark">TF</div>
        <p>Loading workspace...</p>
      </main>
    );
  }

  if (!user) {
    return <AuthScreen onAuth={setUser} />;
  }

  return (
    <div className="app-shell">
      <Sidebar view={view} setView={setView} user={user} onLogout={logout} />
      <main className="main-content">
        <Topbar
          title={pageTitle}
          subtitle={pageSubtitle}
          refreshing={refreshing}
          onCreateProject={() => setModal({ type: "project" })}
          onCreateTask={() => setModal({ type: "task" })}
        />

        {view === "dashboard" && <Dashboard dashboard={workspace.dashboard} tasks={workspace.tasks} />}
        {view === "projects" && (
          <ProjectsView
            projects={workspace.projects}
            selectedProjectId={selectedProjectId}
            setSelectedProjectId={setSelectedProjectId}
            projectDetail={projectDetail}
            users={workspace.users}
            user={user}
            onOpenProject={(project) => setModal({ type: "project", project })}
            onOpenTask={(options) => setModal({ type: "task", ...options })}
            onOpenMember={(project) => setModal({ type: "member", project })}
            onDeleteProject={(id) => runAction(() => api(`/api/projects/${id}`, { method: "DELETE" }), "Project deleted")}
            onUpdateMemberRole={(projectId, userId, role) =>
              runAction(() => api(`/api/projects/${projectId}/members/${userId}`, { method: "PATCH", body: { role } }), "Member role updated")
            }
            onRemoveMember={(projectId, userId) => runAction(() => api(`/api/projects/${projectId}/members/${userId}`, { method: "DELETE" }), "Member removed")}
            onUpdateTaskStatus={(taskId, status) => runAction(() => api(`/api/tasks/${taskId}`, { method: "PATCH", body: { status } }))}
          />
        )}
        {view === "tasks" && (
          <TasksView
            tasks={workspace.tasks}
            projects={workspace.projects}
            users={workspace.users}
            onOpenTask={(options) => setModal({ type: "task", ...options })}
            onUpdateTaskStatus={(taskId, status) => runAction(() => api(`/api/tasks/${taskId}`, { method: "PATCH", body: { status } }))}
          />
        )}
        {view === "team" && <TeamView users={workspace.users} user={user} onUpdateUserRole={(id, role) => runAction(() => api(`/api/users/${id}/role`, { method: "PATCH", body: { role } }), "Role updated")} />}
      </main>

      {toast && <div className="toast">{toast}</div>}

      {modal?.type === "project" && (
        <Modal title={modal.project ? "Edit project" : "New project"} onClose={() => setModal(null)}>
          <ProjectForm
            initialProject={modal.project}
            onCancel={() => setModal(null)}
            onSubmit={(payload) =>
              runAction(
                () =>
                  modal.project
                    ? api(`/api/projects/${modal.project.id}`, { method: "PATCH", body: payload })
                    : api("/api/projects", { method: "POST", body: payload }),
                modal.project ? "Project updated" : "Project created"
              )
            }
          />
        </Modal>
      )}

      {modal?.type === "task" && (
        <Modal title="New task" onClose={() => setModal(null)}>
          <TaskForm
            projects={workspace.projects}
            users={workspace.users}
            projectDetail={projectDetail}
            initialProjectId={modal.projectId || selectedProjectId}
            onCancel={() => setModal(null)}
            onSubmit={(payload) => runAction(() => api("/api/tasks", { method: "POST", body: payload }), "Task created")}
          />
        </Modal>
      )}

      {modal?.type === "member" && (
        <Modal title="Add member" onClose={() => setModal(null)}>
          <MemberForm
            users={workspace.users}
            project={projectDetail}
            onCancel={() => setModal(null)}
            onSubmit={(payload) => runAction(() => api(`/api/projects/${modal.project.id}/members`, { method: "POST", body: payload }), "Member added")}
          />
        </Modal>
      )}
    </div>
  );
}
