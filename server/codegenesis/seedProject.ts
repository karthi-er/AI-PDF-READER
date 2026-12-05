import { AGENT_DEFINITIONS, type ProjectRecord } from '../../src/codegenesis/types.ts';
import { detectLanguage, inferModuleGroup } from '../../src/codegenesis/workspaceLogic.ts';

function buildSeedFile(id: string, path: string, content: string, updatedAt: string) {
  return {
    id,
    path,
    language: detectLanguage(path),
    content,
    updatedAt,
    moduleGroup: inferModuleGroup(path),
  };
}

export function createSeededStudentManagementProject(): ProjectRecord {
  const now = new Date().toISOString();
  const projectId = 'proj_student_mgmt_01';

  const files = [
    buildSeedFile(
      'file_main_py',
      'backend/app/main.py',
      `"""Student Management System - Core Service & CLI Verification Runner."""
from datetime import date
from backend.app.models import StudentRecord, AttendanceEntry, MarkRecord
from backend.app.service import StudentManagementService


def build_demo_registry() -> StudentManagementService:
    svc = StudentManagementService()
    s1 = svc.register_student("STU-101", "Aarav Mehta", "aarav@university.edu", "Computer Science")
    s2 = svc.register_student("STU-102", "Maya Lin", "maya@university.edu", "Data Engineering")

    svc.mark_attendance(s1.student_id, date(2026, 12, 1), True)
    svc.mark_attendance(s1.student_id, date(2026, 12, 2), True)
    svc.mark_attendance(s2.student_id, date(2026, 12, 1), True)
    svc.mark_attendance(s2.student_id, date(2026, 12, 2), False)

    svc.record_marks(s1.student_id, "Algorithms", 94, 100)
    svc.record_marks(s1.student_id, "Database Systems", 89, 100)
    svc.record_marks(s2.student_id, "Algorithms", 91, 100)
    return svc


if __name__ == "__main__":
    service = build_demo_registry()
    summary = service.admin_dashboard_summary()
    print("=== STUDENT MANAGEMENT SYSTEM RUNTIME ===")
    print(f"Total Students: {summary['total_students']}")
    print(f"Average Attendance Rate: {summary['average_attendance_pct']}%")
    print(f"Average GPA Score: {summary['average_score_pct']}%")
    for student in service.list_students():
        rate = service.get_attendance_rate(student.student_id)
        avg = service.get_average_marks(student.student_id)
        print(f" - {student.student_id} | {student.full_name} ({student.department}) | Attendance={rate}% | Marks={avg}%")
`,
      now
    ),
    buildSeedFile(
      'file_models_py',
      'backend/app/models.py',
      `from dataclasses import dataclass, field
from datetime import date
from typing import List


@dataclass
class StudentRecord:
    student_id: str
    full_name: str
    email: str
    department: str
    active: bool = True


@dataclass
class AttendanceEntry:
    student_id: str
    session_date: date
    present: bool


@dataclass
class MarkRecord:
    student_id: str
    subject: str
    score: float
    max_score: float = 100.0

    @property
    def percentage(self) -> float:
        if self.max_score <= 0:
            raise ValueError("max_score must be positive")
        return round((self.score / self.max_score) * 100.0, 2)
`,
      now
    ),
    buildSeedFile(
      'file_service_py',
      'backend/app/service.py',
      `from datetime import date
from typing import Dict, List
from backend.app.models import StudentRecord, AttendanceEntry, MarkRecord


class StudentManagementService:
    def __init__(self) -> None:
        self._students: Dict[str, StudentRecord] = {}
        self._attendance: List[AttendanceEntry] = []
        self._marks: List[MarkRecord] = []

    def register_student(self, student_id: str, full_name: str, email: str, department: str) -> StudentRecord:
        if not student_id.strip():
            raise ValueError("student_id is required")
        if student_id in self._students:
            raise ValueError(f"Duplicate student_id: {student_id}")
        if "@" not in email:
            raise ValueError(f"Invalid email address: {email}")
        record = StudentRecord(
            student_id=student_id.strip(),
            full_name=full_name.strip(),
            email=email.strip().lower(),
            department=department.strip(),
        )
        self._students[record.student_id] = record
        return record

    def list_students(self) -> List[StudentRecord]:
        return list(self._students.values())

    def mark_attendance(self, student_id: str, session_date: date, present: bool) -> AttendanceEntry:
        if student_id not in self._students:
            raise KeyError(f"Unknown student_id: {student_id}")
        entry = AttendanceEntry(student_id=student_id, session_date=session_date, present=present)
        self._attendance.append(entry)
        return entry

    def get_attendance_rate(self, student_id: str) -> float:
        entries = [a for a in self._attendance if a.student_id == student_id]
        if not entries:
            return 0.0
        present_count = sum(1 for a in entries if a.present)
        return round((present_count / len(entries)) * 100.0, 2)

    def record_marks(self, student_id: str, subject: str, score: float, max_score: float = 100.0) -> MarkRecord:
        if student_id not in self._students:
            raise KeyError(f"Unknown student_id: {student_id}")
        if score < 0 or score > max_score:
            raise ValueError("score must be between 0 and max_score")
        mark = MarkRecord(student_id=student_id, subject=subject.strip(), score=score, max_score=max_score)
        self._marks.append(mark)
        return mark

    def get_average_marks(self, student_id: str) -> float:
        records = [m for m in self._marks if m.student_id == student_id]
        if not records:
            return 0.0
        return round(sum(m.percentage for m in records) / len(records), 2)

    def admin_dashboard_summary(self) -> Dict[str, float]:
        total_students = len(self._students)
        if total_students == 0:
            return {"total_students": 0, "average_attendance_pct": 0.0, "average_score_pct": 0.0}
        att_rates = [self.get_attendance_rate(sid) for sid in self._students]
        mark_avgs = [self.get_average_marks(sid) for sid in self._students]
        return {
            "total_students": total_students,
            "average_attendance_pct": round(sum(att_rates) / total_students, 2),
            "average_score_pct": round(sum(mark_avgs) / total_students, 2),
        }
`,
      now
    ),
    buildSeedFile(
      'file_schema_sql',
      'database/schema.sql',
      `-- PostgreSQL / SQLAlchemy Reference Schema for Student Management System
CREATE TABLE IF NOT EXISTS students (
  id SERIAL PRIMARY KEY,
  student_code VARCHAR(32) UNIQUE NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(254) UNIQUE NOT NULL,
  department VARCHAR(100) NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS attendance (
  id SERIAL PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  session_date DATE NOT NULL,
  present BOOLEAN NOT NULL,
  UNIQUE(student_id, session_date)
);

CREATE TABLE IF NOT EXISTS marks (
  id SERIAL PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  subject VARCHAR(100) NOT NULL,
  score NUMERIC(5,2) NOT NULL CHECK (score >= 0),
  max_score NUMERIC(5,2) NOT NULL CHECK (max_score > 0),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`,
      now
    ),
    buildSeedFile(
      'file_frontend_tsx',
      'frontend/src/AdminDashboard.tsx',
      `import React from 'react';

export interface StudentSummary {
  studentId: string;
  fullName: string;
  department: string;
  attendancePct: number;
  averageScorePct: number;
}

export function AdminDashboard({ students }: { students: StudentSummary[] }) {
  return (
    <div className="p-6 bg-slate-950 text-slate-100 rounded-xl border border-cyan-500/20">
      <h1 className="text-xl font-semibold text-cyan-300">Student Management Admin Dashboard</h1>
      <div className="mt-4 grid gap-3">
        {students.map((s) => (
          <div key={s.studentId} className="flex items-center justify-between p-3 bg-slate-900 rounded-lg">
            <div>
              <p className="font-medium">{s.fullName}</p>
              <p className="text-xs text-slate-400">{s.studentId} • {s.department}</p>
            </div>
            <div className="text-right text-sm font-mono">
              <p className="text-emerald-400">Attendance: {s.attendancePct}%</p>
              <p className="text-cyan-300">Average: {s.averageScorePct}%</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
`,
      now
    ),
    buildSeedFile(
      'file_tests_py',
      'tests/test_student_service.py',
      `import unittest
from datetime import date
from backend.app.service import StudentManagementService


class TestStudentManagementService(unittest.TestCase):
    def setUp(self) -> None:
        self.svc = StudentManagementService()
        self.svc.register_student("STU-001", "Elena Rostova", "elena@uni.edu", "AI Systems")

    def test_duplicate_student_rejected(self) -> None:
        with self.assertRaises(ValueError):
            self.svc.register_student("STU-001", "Clone", "clone@uni.edu", "AI Systems")

    def test_attendance_rate_calculation(self) -> None:
        self.svc.mark_attendance("STU-001", date(2026, 12, 1), True)
        self.svc.mark_attendance("STU-001", date(2026, 12, 2), False)
        self.assertEqual(self.svc.get_attendance_rate("STU-001"), 50.0)

    def test_marks_and_bounds_validation(self) -> None:
        self.svc.record_marks("STU-001", "Linear Algebra", 88, 100)
        self.svc.record_marks("STU-001", "Compilers", 92, 100)
        self.assertEqual(self.svc.get_average_marks("STU-001"), 90.0)
        with self.assertRaises(ValueError):
            self.svc.record_marks("STU-001", "Invalid", 110, 100)

    def test_admin_dashboard_summary(self) -> None:
        self.svc.mark_attendance("STU-001", date(2026, 12, 1), True)
        self.svc.record_marks("STU-001", "ML", 95, 100)
        summary = self.svc.admin_dashboard_summary()
        self.assertEqual(summary["total_students"], 1)
        self.assertEqual(summary["average_attendance_pct"], 100.0)
        self.assertEqual(summary["average_score_pct"], 95.0)


if __name__ == "__main__":
    unittest.main()
`,
      now
    ),
    buildSeedFile(
      'file_dockerfile',
      'Dockerfile',
      `FROM python:3.11-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
CMD ["python3", "-m", "backend.app.main"]
`,
      now
    ),
    buildSeedFile(
      'file_compose',
      'docker-compose.yml',
      `services:
  api:
    build: .
    ports:
      - "8000:8000"
    environment:
      - DATABASE_URL=postgresql://postgres:postgres@db:5432/student_mgmt
    depends_on:
      - db
  db:
    image: postgres:16-alpine
    environment:
      - POSTGRES_DB=student_mgmt
      - POSTGRES_PASSWORD=postgres
`,
      now
    ),
    buildSeedFile(
      'file_reqs',
      'requirements.txt',
      `fastapi>=0.115.0
pydantic>=2.9.0
sqlalchemy>=2.0.35
pytest>=8.3.0
`,
      now
    ),
    buildSeedFile(
      'file_readme',
      'README.md',
      `# Student Management System (Synthesized by CODEGENESIS)

## Overview
Full-stack academic management platform featuring role-safe student registration, attendance percentage computation, subject marks management, and admin analytics.

## Modules
- \`backend/app/models.py\`: Domain dataclasses and grade percentage calculation.
- \`backend/app/service.py\`: Core registration, attendance, marks, and summary service.
- \`backend/app/main.py\`: Executable service showcase runner.
- \`database/schema.sql\`: Relational PostgreSQL schema with integrity constraints.
- \`frontend/src/AdminDashboard.tsx\`: TypeScript React admin summary view.
- \`tests/test_student_service.py\`: Automated unit test suite.
`,
      now
    ),
  ];

  return {
    id: projectId,
    ownerId: 'local-workspace',
    name: 'Student Management System',
    description:
      'Autonomous full-stack academic platform with student registration, attendance tracking, marks management, and admin analytics.',
    prompt:
      'Build a student management system with authentication, student registration, attendance tracking, marks management and an admin dashboard.',
    stack: 'Python + FastAPI + PostgreSQL Schema + React TypeScript + Docker',
    status: 'ready',
    activeAgent: null,
    healthScore: 96,
    files,
    requirements: {
      id: 'req_01',
      projectName: 'Student Management System',
      summary:
        'Modular academic records system validating unique student IDs, attendance ratios, bounded subject scores, and aggregated admin metrics.',
      functionalRequirements: [
        'Register students with unique student ID, email validation, and department assignment.',
        'Record daily attendance sessions and compute real-time attendance percentages.',
        'Capture subject marks with upper/lower score validation and GPA percentage averages.',
        'Provide an admin dashboard summary aggregating enrollment, attendance, and academic performance.',
      ],
      nonFunctionalRequirements: [
        'Strict input validation rejecting malformed emails, duplicate IDs, and out-of-range marks.',
        'Isolated sandbox execution with deterministic unit tests and zero external side effects.',
        'Containerized deployment readiness via Dockerfile and docker-compose.yml.',
      ],
      entities: [
        { name: 'StudentRecord', fields: ['student_id', 'full_name', 'email', 'department', 'active'] },
        { name: 'AttendanceEntry', fields: ['student_id', 'session_date', 'present'] },
        { name: 'MarkRecord', fields: ['student_id', 'subject', 'score', 'max_score'] },
      ],
      missingInformation: ['Confirm institution grading scale weights (100-point vs 4.0 GPA).'],
      createdAt: now,
    },
    architecture: {
      overview:
        'Layered modular architecture separating domain models, stateful service validation, relational schema DDL, React admin UI, and automated unit tests.',
      techStack: ['Python 3.11', 'FastAPI / Dataclasses', 'PostgreSQL DDL', 'React + TypeScript', 'Docker Compose'],
      databaseTables: [
        { name: 'students', columns: ['id', 'student_code', 'full_name', 'email', 'department', 'active'] },
        { name: 'attendance', columns: ['id', 'student_id', 'session_date', 'present'] },
        { name: 'marks', columns: ['id', 'student_id', 'subject', 'score', 'max_score'] },
      ],
      apiEndpoints: [
        { method: 'POST', path: '/api/students', summary: 'Register a new student record' },
        { method: 'POST', path: '/api/attendance', summary: 'Log attendance session for student' },
        { method: 'POST', path: '/api/marks', summary: 'Submit subject score and recalculate average' },
        { method: 'GET', path: '/api/admin/summary', summary: 'Retrieve aggregated cohort metrics' },
      ],
      folderStructure: files.map((f) => f.path),
      nodes: [
        { id: 'frontend', label: 'React Admin UI', layer: 'frontend', files: ['frontend/src/AdminDashboard.tsx'] },
        {
          id: 'backend',
          label: 'Python Service Core',
          layer: 'backend',
          files: ['backend/app/main.py', 'backend/app/service.py', 'backend/app/models.py'],
        },
        { id: 'database', label: 'PostgreSQL Schema', layer: 'database', files: ['database/schema.sql'] },
        { id: 'tests', label: 'Unit Test Suite', layer: 'tests', files: ['tests/test_student_service.py'] },
        { id: 'sandbox', label: 'Docker Sandbox', layer: 'sandbox', files: ['Dockerfile', 'docker-compose.yml'] },
        { id: 'docs', label: 'Project Docs', layer: 'docs', files: ['README.md'] },
      ],
      edges: [
        { from: 'frontend', to: 'backend', protocol: 'REST JSON' },
        { from: 'backend', to: 'database', protocol: 'SQLAlchemy' },
        { from: 'tests', to: 'backend', protocol: 'unittest' },
        { from: 'sandbox', to: 'backend', protocol: 'Container' },
        { from: 'docs', to: 'backend', protocol: 'OpenAPI / MD' },
      ],
    },
    agentTasks: AGENT_DEFINITIONS.map((def) => ({
      id: `task_${def.id}`,
      agentId: def.id,
      agentName: def.name,
      stepOrder: def.stepOrder,
      status: 'completed',
      summary: `${def.name} completed verification for Student Management System.`,
      durationMs: 420 + def.stepOrder * 115,
      updatedAt: now,
    })),
    agentLogs: [
      {
        id: 'log_01',
        agentId: 'requirement_analyst',
        agentName: 'Requirement Analyst',
        level: 'success',
        message: 'Extracted 4 functional requirements and 3 core entities (Student, Attendance, Marks).',
        createdAt: now,
      },
      {
        id: 'log_02',
        agentId: 'software_architect',
        agentName: 'Software Architect',
        level: 'success',
        message: 'Designed 6-module topology across backend service, SQL DDL, React UI, tests, and Docker.',
        createdAt: now,
      },
      {
        id: 'log_03',
        agentId: 'code_executor',
        agentName: 'Code Execution Agent',
        level: 'success',
        message: 'Executed backend/app/main.py in isolated sandbox (exitCode=0).',
        createdAt: now,
      },
      {
        id: 'log_04',
        agentId: 'testing_agent',
        agentName: 'Testing Agent',
        level: 'success',
        message: '4/4 unit tests passed in tests/test_student_service.py.',
        createdAt: now,
      },
    ],
    executionLogs: [
      {
        id: 'exec_seed_01',
        entryFile: 'backend/app/main.py',
        language: 'python',
        command: 'python3 -I backend/app/main.py',
        exitCode: 0,
        stdout:
          '=== STUDENT MANAGEMENT SYSTEM RUNTIME ===\nTotal Students: 2\nAverage Attendance Rate: 75.0%\nAverage GPA Score: 91.25%\n - STU-101 | Aarav Mehta (Computer Science) | Attendance=100.0% | Marks=91.5%\n - STU-102 | Maya Lin (Data Engineering) | Attendance=50.0% | Marks=91.0%',
        stderr: '',
        durationMs: 48,
        memoryLimitMb: 256,
        timeoutMs: 8000,
        createdAt: now,
      },
    ],
    debuggingHistory: [],
    testResults: [
      {
        id: 'test_seed_01',
        suiteName: 'tests/test*.py',
        framework: 'unittest',
        passedCount: 4,
        failedCount: 0,
        totalCount: 4,
        durationMs: 54,
        output:
          'test_admin_dashboard_summary ... ok\ntest_attendance_rate_calculation ... ok\ntest_duplicate_student_rejected ... ok\ntest_marks_and_bounds_validation ... ok\n\nRan 4 tests in 0.002s\nOK',
        cases: [
          { name: 'test_admin_dashboard_summary', status: 'passed', durationMs: 12 },
          { name: 'test_attendance_rate_calculation', status: 'passed', durationMs: 14 },
          { name: 'test_duplicate_student_rejected', status: 'passed', durationMs: 15 },
          { name: 'test_marks_and_bounds_validation', status: 'passed', durationMs: 13 },
        ],
        createdAt: now,
      },
    ],
    codeReview: {
      score: 96,
      securityStatus: 'hardened',
      summary: 'Clean separation of domain models and validation rules. Zero unsafe dynamic eval or shell escapes detected.',
      findings: [
        {
          severity: 'info',
          file: 'backend/app/service.py',
          message: 'All score and email bounds are explicitly enforced prior to persistence.',
          recommendation: 'Add password hashing (argon2/bcrypt) when wiring live user login endpoints.',
        },
      ],
      updatedAt: now,
    },
    versions: [
      {
        id: 'ver_01',
        label: 'v1.0.0 — Autonomous Synthesis Verified',
        summary: 'Initial full-stack generation verified with 4/4 passing unit tests.',
        fileCount: files.length,
        snapshotFiles: files.map((f) => ({ path: f.path, language: f.language, content: f.content })),
        createdAt: now,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };
}
