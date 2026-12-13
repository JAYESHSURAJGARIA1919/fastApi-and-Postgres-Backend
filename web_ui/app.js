// StudentOS frontend — connects to the FastAPI endpoints in main.py.

const API_BASE = " https://fastapi-and-postgres-backend-1.onrender.com"; // Change this if your backend runs elsewhere.
const PAGE_SIZE = 10;

const $ = (selector) => document.querySelector(selector);

const state = {
  page: 1,
  total: 0,
  editingId: null,
  loading: false,
  students: [],
  courses: []
};

const els = {
  rows: $("#studentRows"),
  search: $("#searchInput"),
  course: $("#courseFilter"),
  city: $("#cityFilter"),
  sort: $("#sortSelect"),
  modal: $("#studentModal"),
  form: $("#studentForm"),
  error: $("#formError")
};

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function initials(name) {
  return String(name || "?")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(p => p[0])
    .join("")
    .toUpperCase();
}

function gradeFor(marks) {
  return marks >= 90 ? "A+" :
    marks >= 75 ? "A" :
    marks >= 60 ? "B" : "C";
}

function showToast(message, type = "success") {
  const toast = document.createElement("div");

  toast.className = `toast ${type}`;
  toast.textContent = message;

  $("#toastRegion").appendChild(toast);

  setTimeout(() => toast.remove(), 3600);
}

function setConnection(online, message) {
  $("#statusDot").className =
    `status-dot ${online ? "online" : "offline"}`;

  $("#connectionText").textContent = message;
}

async function api(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      ...(options.body
        ? { "Content-Type": "application/json" }
        : {}),
      ...(options.headers || {})
    }
  });

  const raw = await response.text();

  let data = null;

  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    data = raw;
  }

  if (!response.ok) {
    const detail =
      data && typeof data === "object" ? data.detail : null;

    const message = Array.isArray(detail)
      ? detail.map(e => e.msg).join(", ")
      : (detail || `Request failed (${response.status})`);

    throw new Error(message);
  }

  return data;
}

function queryString() {
  const params = new URLSearchParams();

  const search = els.search.value.trim();

  // Backend supports course and city filters.
  // Name and ID search is done on the currently loaded page.

  if (els.course.value) {
    params.set("course", els.course.value);
  }

  if (els.city.value) {
    params.set("city", els.city.value);
  }

  const [sortBy, order] = els.sort.value.split(":");

  params.set("sort_by", sortBy);
  params.set("order", order);
  params.set("page", String(state.page));
  params.set("limit", String(PAGE_SIZE));

  return {
    query: params.toString(),
    search
  };
}

async function loadStudents() {
  if (state.loading) return;

  state.loading = true;

  els.rows.innerHTML = `
    <tr>
      <td colspan="7">
        <div class="loading-state">
          <span class="loader"></span>
          Loading student records…
        </div>
      </td>
    </tr>
  `;

  try {
    const { query, search } = queryString();

    const pageRows = await api(`/students?${query}`);

    setConnection(true, "API connected");

    state.students = Array.isArray(pageRows) ? pageRows : [];

    // Local search applies to the currently loaded API page.
    const visible = search
      ? state.students.filter(s =>
          `${s.name} ${s.id}`
            .toLowerCase()
            .includes(search.toLowerCase())
        )
      : state.students;

    renderRows(visible);

    updateStats(state.students);

    state.total = state.students.length;

    $("#resultsLabel").textContent =
      `${visible.length} record${visible.length === 1 ? "" : "s"} on this page`;

    $("#pageLabel").textContent = `Page ${state.page}`;

    $("#prevPage").disabled = state.page <= 1;

    $("#nextPage").disabled =
      state.students.length < PAGE_SIZE;

    $("#sideCount").textContent = state.students.length;

    $("#updatedLabel").textContent =
      `Updated ${new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit"
      })}`;

    populateCourses(state.students);

  } catch (error) {
    setConnection(false, "API unavailable");

    els.rows.innerHTML = `
      <tr>
        <td colspan="7">
          <div class="empty-state">
            <strong>Could not load student records</strong>
            <span>
              ${escapeHtml(error.message)}.
              Check that FastAPI is running.
            </span>
          </div>
        </td>
      </tr>
    `;

    $("#resultsLabel").textContent = "No data available";

    showToast(
      "Could not connect to the API. Check the backend URL and CORS settings.",
      "error"
    );

  } finally {
    state.loading = false;
  }
}

function renderRows(students) {
  if (!students.length) {
    els.rows.innerHTML = `
      <tr>
        <td colspan="7">
          <div class="empty-state">
            <strong>No students found</strong>
            <span>Try adjusting your search or filters.</span>
          </div>
        </td>
      </tr>
    `;

    return;
  }

  els.rows.innerHTML = students.map(s => {
    const marks = Number(s.marks) || 0;

    const grade = s.grade || gradeFor(marks);

    const gradeClass =
      grade === "B" ? "grade-b" :
      grade === "C" ? "grade-c" : "";

    return `
      <tr>
        <td>
          <div class="student-cell">
            <div class="student-avatar">
              ${escapeHtml(initials(s.name))}
            </div>

            <div>
              <div class="student-name">
                ${escapeHtml(s.name)}
              </div>

              <div class="student-id">
                ${escapeHtml(s.id)}
              </div>
            </div>
          </div>
        </td>

        <td>
          <span class="course-tag">
            ${escapeHtml(s.course)}
          </span>
        </td>

        <td>${escapeHtml(s.city)}</td>

        <td>${escapeHtml(s.age)}</td>

        <td>
          <div class="marks-cell">
            <span>${marks}</span>

            <span class="marks-track">
              <span
                class="marks-fill"
                style="display:block;width:${Math.max(0, Math.min(100, marks))}%">
              </span>
            </span>
          </div>
        </td>

        <td>
          <span class="grade ${gradeClass}">
            ${escapeHtml(grade)}
          </span>
        </td>

        <td>
          <div class="row-actions">
            <button
              class="row-action"
              data-action="edit"
              data-id="${escapeHtml(s.id)}"
              title="Edit student"
              aria-label="Edit ${escapeHtml(s.name)}">
              ✎
            </button>

            <button
              class="row-action delete"
              data-action="delete"
              data-id="${escapeHtml(s.id)}"
              title="Delete student"
              aria-label="Delete ${escapeHtml(s.name)}">
              ⌫
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

function updateStats(students) {
  // Statistics are calculated from the records on the current API page.

  const count = students.length;

  const avg = count
    ? Math.round(
        students.reduce(
          (sum, s) => sum + Number(s.marks || 0),
          0
        ) / count
      )
    : 0;

  $("#totalStat").textContent = count;

  $("#averageStat").innerHTML =
    `${avg}<small>/100</small>`;

  $("#topStat").textContent =
    students.filter(s => Number(s.marks) >= 90).length;

  $("#coursesStat").textContent =
    new Set(students.map(s => s.course)).size;
}

function populateCourses(students) {
  const current = els.course.value;

  const courses = [
    ...new Set(
      students.map(s => s.course).filter(Boolean)
    )
  ].sort();

  const merged = [
    ...new Set([...state.courses, ...courses])
  ].sort();

  state.courses = merged;

  els.course.innerHTML = `
    <option value="">All courses</option>
    ${merged.map(c =>
      `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`
    ).join("")}
  `;

  els.course.value = current;
}

function openModal(student = null) {
  state.editingId = student ? student.id : null;

  els.form.reset();
  els.error.textContent = "";

  $("#modalTitle").textContent =
    student ? "Edit student" : "Add student";

  $("#modalDescription").textContent =
    student
      ? `Update the details for ${student.name}.`
      : "Enter the details below to create a record.";

  $("#studentId").disabled = Boolean(student);

  if (student) {
    $("#studentId").value = student.id;
    $("#studentName").value = student.name;
    $("#studentAge").value = student.age;
    $("#studentCourse").value = student.course;
    $("#studentCity").value = student.city;
    $("#studentMarks").value = student.marks;
  }

  els.modal.classList.add("open");

  els.modal.setAttribute("aria-hidden", "false");

  setTimeout(() => {
    (student ? $("#studentName") : $("#studentId")).focus();
  }, 50);
}

function closeModal() {
  els.modal.classList.remove("open");

  els.modal.setAttribute("aria-hidden", "true");

  state.editingId = null;
}

async function submitStudent(event) {
  event.preventDefault();

  els.error.textContent = "";

  const form = new FormData(els.form);

  const payload = {
    name: String(form.get("name")).trim(),
    age: Number(form.get("age")),
    course: String(form.get("course")).trim(),
    city: form.get("city"),
    marks: Number(form.get("marks"))
  };

  if (!state.editingId) {
    payload.id = String(form.get("id"))
      .trim()
      .toUpperCase();
  }

  const button = $("#saveStudentBtn");

  button.disabled = true;
  button.textContent = "Saving…";

  try {
    if (state.editingId) {
      await api(
        `/update_student/${encodeURIComponent(state.editingId)}`,
        {
          method: "PUT",
          body: JSON.stringify(payload)
        }
      );
    } else {
      await api("/CreateStudent", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    }

    const wasEditing = Boolean(state.editingId);

    closeModal();

    showToast(
      wasEditing
        ? "Student updated successfully."
        : "Student created successfully."
    );

    state.page = 1;

    await loadStudents();

  } catch (error) {
    els.error.textContent = error.message;

  } finally {
    button.disabled = false;
    button.innerHTML = 'Save student <span>→</span>';
  }
}

async function deleteStudent(id) {
  if (!confirm(`Delete student ${id}? This action cannot be undone.`)) {
    return;
  }

  try {
    await api(
      `/DeleteStudent/${encodeURIComponent(id)}`,
      {
        method: "DELETE"
      }
    );

    showToast(`Student ${id} deleted.`);

    await loadStudents();

  } catch (error) {
    showToast(error.message, "error");
  }
}

// Edit and delete buttons inside the student table.

els.rows.addEventListener("click", async event => {
  const button = event.target.closest("button[data-action]");

  if (!button) return;

  const id = button.dataset.id;

  if (button.dataset.action === "delete") {
    return deleteStudent(id);
  }

  try {
    const student = await api(
      `/Student/${encodeURIComponent(id)}`
    );

    openModal(student);

  } catch (error) {
    showToast(error.message, "error");
  }
});

// Add student buttons.

$("#addBtn").addEventListener("click", () => openModal());

$("#topAddBtn").addEventListener("click", () => openModal());

// Modal controls.

$("#closeModal").addEventListener("click", closeModal);

$("#cancelModal").addEventListener("click", closeModal);

els.modal.addEventListener("click", event => {
  if (event.target === els.modal) {
    closeModal();
  }
});

// Keyboard shortcuts.

document.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    closeModal();
  }

  if (
    event.key === "/" &&
    !["INPUT", "TEXTAREA", "SELECT"].includes(
      document.activeElement.tagName
    )
  ) {
    event.preventDefault();
    els.search.focus();
  }
});

// Form submission.

els.form.addEventListener("submit", submitStudent);

// Search with a small delay.

let searchTimer;

els.search.addEventListener("input", () => {
  clearTimeout(searchTimer);

  searchTimer = setTimeout(() => {
    state.page = 1;
    loadStudents();
  }, 250);
});

// Filters and sorting.

[els.course, els.city, els.sort].forEach(element => {
  element.addEventListener("change", () => {
    state.page = 1;
    loadStudents();
  });
});

// Pagination.

$("#prevPage").addEventListener("click", () => {
  if (state.page > 1) {
    state.page--;
    loadStudents();
  }
});

$("#nextPage").addEventListener("click", () => {
  if (state.students.length === PAGE_SIZE) {
    state.page++;
    loadStudents();
  }
});

// Refresh button.

$("#refreshBtn").addEventListener("click", loadStudents);

// Current date.

$("#todayLabel").textContent =
  new Date().toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric"
  });

// Mobile sidebar.

$("#menuToggle").addEventListener("click", () => {
  $("#sidebar").classList.toggle("open");
});

document.addEventListener("click", event => {
  if (
    window.innerWidth <= 760 &&
    !event.target.closest("#sidebar") &&
    !event.target.closest("#menuToggle")
  ) {
    $("#sidebar").classList.remove("open");
  }
});

// Start the application.

loadStudents();