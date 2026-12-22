# Kore-Standards: AI-Powered Job Matching Platform for Uganda

![Project Status](https://img.shields.io/badge/Status-Development-orange)
![University](https://img.shields.io/badge/MUBS-Faculty%20of%20Computing-blue)
![License](https://img.shields.io/badge/License-Apache%202.0-red)

## 📖 Project Overview

**Kore-Standards** is a capstone project developed by final-year Business Computing students at **Makerere University Business School (MUBS)**. The platform addresses fragmentation in Uganda's labor market by centralizing employment opportunities and proposing a transparent, role-specific assessment journey for job seekers and employers.

Local semantic search and assisted interview prompts are available. KORE reviewers assign all assessment scores. Search relevance must remain separate from an interview or hiring decision, with human review for uncertain or adverse outcomes.

See the current direction in [PRODUCT_VISION.md](./PRODUCT_VISION.md), the data and trust boundaries in [ARCHITECTURE.md](./ARCHITECTURE.md), and delivery gates in [ROADMAP.md](./ROADMAP.md).

For implementation details, see [CONTRIBUTING.md](./CONTRIBUTING.md), [DEV_NOTES.md](./DEV_NOTES.md), [ToDo.md](./ToDo.md), and [PRODUCTION_TODO.md](./PRODUCTION_TODO.md). [KEY_NOTES.md](./KEY_NOTES.md) preserves historical lessons; it is not a current-state specification.

### Problem Statement

Uganda's labor market faces significant challenges:

- **Fragmentation**: Job opportunities scattered across multiple platforms (LinkedIn, BrighterMonday, social media)
- **Ghost Jobs & Scams**: Unverified employers posting fraudulent job listings
- **Inefficient Matching**: Traditional keyword-based search missing qualified candidates
- **Accessibility**: Limited mobile-first solutions for low-bandwidth environments

### Solution Approach

Kore-Standards employs a **Design Science Research (DSR) methodology** to create an artifact (the platform) that addresses these identified problems through:

1. **Role-specific assessment**: Criteria, questions, answers, evidence, model version, and reviewer reasons remain tied to an approved job version.
2. **Employer and vacancy verification**: Verification precedes publication and introduction.
3. **Low-bandwidth participation**: Resumable flows and human alternatives are required.
4. **Dual-user system**: Specialized interfaces for job seekers and employers.

---

## 🚀 Key Features

Use the [Dokploy VPS deployment guide](deploy/DOKPLOY.md) and [Uganda pilot runbook](PILOT.md) for staging, monitoring, backup recovery and privacy controls.

### Current implementation

- Public job board with city, district, work arrangement, employment type and experience filters. Salaries display in UGX.
- Clerk sign-in, organization selection, role checks and employer pricing. Employers can draft, edit, publish, feature, delist and delete listings.
- PostgreSQL and Drizzle store ten related tables. Publishing and featuring enforce organization limits inside a transaction.
- Candidates can upload or replace a private PDF of up to 8 MiB, apply with an optional cover letter and track progress at `/applications`. Each submission keeps its original résumé version.
- KORE staff verify employers and vacancies, assign reviewers and introduce selected applicants. Recruiters search the shortlist, arrange interviews, share feedback and confirm hiring decisions.
- Inngest handles six signed Clerk identity events, an application cache refresh, private résumé summaries and daily opt-in job and introduction digests.

### Phase 2 setup

1. Apply migrations through `0007_hiring_events.sql`. Existing vacancies without approvals disappear from the public board until reviewed. They remain in the employer dashboard. Rehearse this transition before upgrading an active board.
2. Configure `KORE_VERIFIER_IDS` and `KORE_REVIEWER_IDS` with comma-separated Clerk user IDs for trusted staff. Empty lists deny access. Restart the app. Employers request verification from the vacancy. Staff use `/review` to check business evidence and job terms, assign a reviewer or request changes. Staff cannot review a company they belong to.
3. Applicants manage preferences at `/user-settings/notifications`. Employer members manage their own organization-specific preferences at `/employer/user-settings`. The Clerk permissions `org:job_listing_applications:change_stage` and `org:job_listing_applications:change_rating` govern recruiter actions. Either permits viewing introduced applicants.
4. Configure `APP_URL`, `RESEND_API_KEY`, and `ALERT_FROM_EMAIL` with your site origin, Resend key and verified sender. Leave `ALERTS_ENABLED=false` for local testing. Enable only in the intended delivery environment and synchronize the Inngest route. Daily digests run at 07:00 Africa/Kampala. Candidate alert keywords match any comma-separated term in the title, description, city or district. Recruiter digests include only cleared introductions meeting the optional minimum rating.
5. Run `pnpm test:db` against disposable PostgreSQL. Tests exercise active organization isolation, stale verification decisions, reviewer assignment, submitted CV versions, ratings, stages and alert selection without sending mail.

### Phase 3 setup

1. Run `pnpm install --frozen-lockfile` and `pnpm db:migrate`. Install Poppler’s `pdftotext` on the Node.js host, for example from the Ubuntu package `poppler-utils`.
2. Run `pnpm model:setup` in the project root. This downloads and verifies a pinned [MiniLM model and tokenizer](https://huggingface.co/Xenova/all-MiniLM-L6-v2) in `.models/minilm`. Include that directory and the native ONNX Runtime dependency on the server. Restart the server after installing the model. No hosted AI key is needed.
3. Sign in and open `/ai-search`. Try “hybrid PostgreSQL in Wakiso paying at least UGX 2,000,000 per month”. For recommendations, upload a text-based PDF under `/user-settings/resume`. For older uploads, choose **Create summary**. Image-only scans need a text-based replacement. The original board filters and keyword search work without model files.
4. Run `pnpm test:db` after model setup to include live local inference, PDF parsing, data isolation and stale-version tests. Run Inngest alongside the app for background processing. If the queue is unavailable, the upload route can process locally after responding.

### Phase 4 interviews

1. Apply migration 0006 with `pnpm db:migrate`. Use the staff assignments and optional model setup above. Start with synthetic cases until the pilot checks in [ToDo.md](ToDo.md) are complete.
2. After applying, visit `/applications`. Consent to start a written interview or request a human interview. Save answers to generate follow-ups. A change to a main answer clears its previous follow-up response. Switching to a human interview discards the written draft.
3. The assigned KORE reviewer opens `/review` and schedules the live interview in Kampala time. Candidates check their application for instructions. Appointments are in-app only. Conduct the conversation separately, then confirm completion, score all three criteria, and record a private reason and candidate feedback. A reviewer can request another attempt. A declined candidate can request a human reassessment with the assigned reviewer.
4. For each approved role version, have two independent reviewers score the same consented pilot cases and a panel record a separate progression decision. Run `pnpm exec tsx scripts/check-vetting.ts < pilot.json` locally on anonymized data only. Use this synthetic format with three integer scores from 0 through 4 per reviewer.

```json
{"roleVersion":"pilot-v1","cases":[{"first":[4,4,2],"second":[4,4,3],"panelAdvance":true}]}
```

The report compares point gaps, reviewer disagreements at 80% and 85%, and first-reviewer threshold outcomes against panel decisions. A single example cannot validate the rubric. Review disagreements and accommodation outcomes before selecting any benchmark. Neither benchmark controls progression. See the [delivery gates](ROADMAP.md).

### Phase 5 employer shortlist

1. Run `pnpm db:migrate` through migration 0007 before starting this version. Existing introductions retain their current stage and rating. Earlier actions have no reconstructed history.
2. Open an approved vacancy under `/employer`. Search the KORE shortlist by name, filter by stage or scheduled interview, and sort by rating, name or latest introduction. Stage permission controls appointments and decisions. Rating permission controls the separate recruiter rating.
3. Schedule in Kampala time and include a venue or meeting link. Rescheduling and cancellation require a new message. Candidates check `/applications` for updates. The app does not send calendar invitations or host calls.
4. After the appointment starts, refresh the vacancy and confirm the completed interview with feedback. Hiring requires the interviewed stage. A recruiter can decline an introduced candidate earlier. Both outcomes require confirmation and candidate-visible feedback. Final decisions are read-only.
5. Delist vacancies to preserve history. Deleting an application or its vacancy also deletes its timeline. Confirm retention and backup procedures before rollout.

---

## 🏗️ System Architecture

### Technology Stack

| Category            | Technology                                             | Purpose                                    |
| :------------------ | :----------------------------------------------------- | :----------------------------------------- |
| **Framework**       | [Next.js 16](https://nextjs.org/)                      | React framework with App Router            |
| **UI Library**      | [React 19](https://react.dev/)                         | Component-based UI development             |
| **Language**        | [TypeScript](https://www.typescriptlang.org/)          | Type-safe JavaScript                       |
| **Styling**         | [Tailwind CSS 4](https://tailwindcss.com/)             | Utility-first CSS framework                |
| **Database**        | [PostgreSQL 16](https://www.postgresql.org/)           | Relational database (Docker)               |
| **ORM**             | [Drizzle ORM 0.45](https://orm.drizzle.team/)          | Type-safe database toolkit                 |
| **Migrations**      | [Drizzle Kit 0.31](https://orm.drizzle.team/kit-docs/) | Schema migrations generator                |
| **Validation**      | [Zod 4](https://zod.dev/)                              | TypeScript-first schema validation         |
| **Env Management**  | [T3 Env](https://env.t3.gg/)                           | Type-safe environment variables            |
| **Package Manager** | [pnpm](https://pnpm.io/)                               | Fast, disk space efficient package manager |
| **Authentication**  | [Clerk](https://clerk.com/)                            | User authentication & management           |
| **Event Handling**  | [Inngest](https://www.inngest.com/)                   | Event-driven workflows & notifications     |
| **AI Processing**   | Local MiniLM with a rules-based fallback                        | Role-specific assessment and search        |
| **Hosting**         | [Vercel](https://vercel.com/) _(planned)_              | Serverless deployment platform             |

### Architecture Diagram

#### Context Diagram (DFD Level 0)

![Context Diagram](./Kore-Diagrams/KORE_Context_diagram.png)

#### Level Zero Data Flow Diagram

![Level Zero DFD](./Kore-Diagrams/Level_Zero_KORE_diagram.png)

---

## 🗄️ Database Schema

### Entity Relationship Overview

![Entity Relationship Diagram](./Kore-Diagrams/KORE_ERD.png)

### Use Case Overview

![Use Case Diagram](./Kore-Diagrams/KORE_USE.png)

### Table Descriptions

#### 1. **users** - Core User Profiles

Stores information for both job seekers and employers. Designed for Clerk authentication integration.

| Field     | Type      | Constraints           | Description                   |
| :-------- | :-------- | :-------------------- | :---------------------------- |
| id        | varchar   | PRIMARY KEY           | Clerk user ID                 |
| email     | varchar   | NOT NULL, UNIQUE      | User email address            |
| name      | varchar   | NOT NULL              | Full name                     |
| imageUrl  | varchar   | NOT NULL              | Profile picture URL           |
| createdAt | timestamp | NOT NULL, DEFAULT NOW | Account creation timestamp    |
| updatedAt | timestamp | NOT NULL, DEFAULT NOW | Last profile update timestamp |

#### 2. **organizations** - Employer Entities

Represents companies, NGOs, or individual employers posting jobs.

| Field     | Type      | Constraints           | Description                     |
| :-------- | :-------- | :-------------------- | :------------------------------ |
| id        | varchar   | PRIMARY KEY           | Clerk organization ID           |
| name      | varchar   | NOT NULL              | Organization name               |
| imageUrl  | varchar   |                       | Company logo URL                |
| createdAt | timestamp | NOT NULL, DEFAULT NOW | Organization creation timestamp |
| updatedAt | timestamp | NOT NULL, DEFAULT NOW | Last update timestamp           |

#### 3. **job_listings** - Job Postings

Central table for job opportunities with Uganda-specific adaptations.

| Field                | Type      | Constraints           | Description                                                 |
| :------------------- | :-------- | :-------------------- | :---------------------------------------------------------- |
| id                   | uuid      | PRIMARY KEY           | Auto-generated UUID                                         |
| organizationId       | varchar   | FK → organizations    | Posting organization                                        |
| title                | varchar   | NOT NULL              | Job title                                                   |
| description          | text      | NOT NULL              | Full job description                                        |
| wage                 | integer   |                       | Salary amount in UGX                    |
| wageInterval         | enum      |                       | daily/monthly/yearly (daily for casual labor)              |
| district             | varchar   | INDEXED               | Ugandan district (e.g., Kampala, Wakiso)                    |
| city                 | varchar   |                       | City/town                                                   |
| isFeatured           | boolean   | DEFAULT false         | Premium listing flag                                        |
| locationRequirement  | enum      | NOT NULL              | in-office/hybrid/remote                                     |
| experienceLevel      | enum      | NOT NULL              | junior/mid-level/senior                                     |
| status               | enum      | DEFAULT 'draft'       | draft/published/delisted                                    |
| type                 | enum      | NOT NULL              | internship/part-time/full-time/contract (contract for NGOs) |
| postedAt             | timestamp | INDEXED               | Publication timestamp                                       |
| createdAt            | timestamp | NOT NULL, DEFAULT NOW | Creation timestamp                                          |
| updatedAt            | timestamp | NOT NULL, DEFAULT NOW | Last update timestamp                                       |

**Indexes**: district, status, organizationId, postedAt (optimized for search and filtering)

**Uganda-Specific Features**:

- `daily` wage interval for casual labor markets
- `contract` job type for NGO/project-based work common in Uganda
- `district` field for location-based filtering by Ugandan administrative divisions

#### 4. **job_listing_applications** - Application Tracking

Manages job applications. The `interview_attempts` table preserves the evidence and decision for each attempt separately from the editable recruiter rating.

| Field        | Type      | Constraints              | Description                                           |
| :----------- | :-------- | :----------------------- | :---------------------------------------------------- |
| jobListingId | uuid      | COMPOSITE PK, FK → jobs  | Applied job                                           |
| userId       | varchar   | COMPOSITE PK, FK → users | Applicant user                                        |
| resumeFileKey | varchar | FK → resume_files | Submitted version, nullable for legacy applications |
| coverLetter  | text      |                          | Optional cover letter                                 |
| rating       | integer   | NULLABLE                 | Current human rating from 1 to 5, or null |
| stage        | enum      | DEFAULT 'applied'        | denied/applied/interested/interviewed/hired            |
| createdAt    | timestamp | NOT NULL, DEFAULT NOW    | Application submission time                           |
| updatedAt    | timestamp | NOT NULL, DEFAULT NOW    | Last status update time                               |

**Unique Feature**: Composite primary key prevents duplicate applications to the same job.

#### 5. **user_resumes** - Resume Storage

Stores the current résumé pointer and optional summary. The separate `resume_files` table stores owner-scoped PDF bytes in PostgreSQL. Each new application references its submitted file through `resumeFileKey`. Replacing a CV clears the summary and removes the previous file if no application uses it. Older URL-only records require a new upload.

| Field         | Type      | Constraints           | Description                      |
| :------------ | :-------- | :-------------------- | :------------------------------- |
| userId        | varchar   | PRIMARY KEY, FK       | User who owns the resume         |
| resumeFileUrl | varchar   | NOT NULL              | Owner-only download route                |
| resumeFileKey | varchar   | NOT NULL              | Current private file key  |
| aiSummary     | varchar   |                       | AI-extracted skills & experience |
| createdAt     | timestamp | NOT NULL, DEFAULT NOW | Upload timestamp                 |
| updatedAt     | timestamp | NOT NULL, DEFAULT NOW | Last modification timestamp      |

#### 6. **user_notification_settings** - Job Seeker Preferences

Controls email notifications and personalized job matching.

| Field                    | Type      | Constraints           | Description                              |
| :----------------------- | :-------- | :-------------------- | :--------------------------------------- |
| userId                   | varchar   | PRIMARY KEY, FK       | User ID                                  |
| newJobEmailNotifications | boolean   | DEFAULT false         | Receive email alerts for new jobs        |
| aiPrompt                 | varchar   |                       | Custom prompt for AI job recommendations |
| createdAt                | timestamp | NOT NULL, DEFAULT NOW | Settings creation time                   |
| updatedAt                | timestamp | NOT NULL, DEFAULT NOW | Last update time                         |

#### 7. **organization_user_settings** - Employer Preferences

Links users to organizations they manage and configures application notifications.

| Field                            | Type      | Constraints           | Description                            |
| :------------------------------- | :-------- | :-------------------- | :------------------------------------- |
| userId                           | varchar   | COMPOSITE PK, FK      | User managing the organization         |
| organizationId                   | varchar   | COMPOSITE PK, FK      | Managed organization                   |
| newApplicationEmailNotification  | boolean   | DEFAULT false         | Alerts for cleared introductions      |
| minimumRating                    | integer   |                       | Minimum introduction rating from 1 to 5 |
| createdAt                        | timestamp | NOT NULL, DEFAULT NOW | Relationship creation time             |
| updatedAt                        | timestamp | NOT NULL, DEFAULT NOW | Last update time                       |

#### 8. **resume_files** - Private documents

Each row stores a unique key, the owning user ID, PDF content as PostgreSQL `bytea` and the creation timestamp. Deleting a user cascades to owned documents. The download endpoint resolves the current file from the authenticated session.

---

## 👥 The Team

**Project Title**: Developing a WorkConnect Management Platform for Employees and Employers in Uganda

**Supervised by**: Ms. Nyesiga Catherine (Department of Applied Computing & IT)

| Name                         | Registration Number | Role                     | Responsibilities                                      |
| :--------------------------- | :------------------ | :----------------------- | :---------------------------------------------------- |
| **Wampamba Festo**           | 23/U/18503/EVE      | Lead Developer / Backend | System architecture, database design, API development |
| **Grace Kyarikunda Bakeine** | 23/U/10491/PS       | Frontend / UI/UX         | User interface design, React components, user flows   |
| **Kamariza Hellena**         | 23/U/08844/PS       | Research / QA            | User research, testing, quality assurance             |
| **Kawere Edrine**            | 23/U/09440/PS       | Database Architect       | Schema design, query optimization, data integrity     |
| **Talemwa Daniella**         | 23/U/17830/EVE      | Documentation / Analysis | Technical documentation, system analysis              |

---

## 💻 Getting Started (Local Development)

Follow these instructions to set up the project locally on your machine.

### 1. Prerequisites

Ensure you have the following installed on your system:

- **Node.js 24.24.0 LTS** - [Download](https://nodejs.org/)
- **pnpm** at the version declared by the `packageManager` field in `package.json`
- **Docker Desktop** - [Download](https://www.docker.com/products/docker-desktop/) (for PostgreSQL database)
- **Git** - [Download](https://git-scm.com/)

The Phase 1 baseline pins TypeScript 6.0.3. Use the `packageManager` and `engines` fields in `package.json` as the source of truth.

### 2. Clone the Repository

Download the code to your local machine:

```bash
git clone https://github.com/Festo-Wampamba/kore-standards.git
cd kore-standards
```

### 3. Set Up Environment Variables

Copy the example environment file and fill in your values:

```bash
cp .env.example .env
```

Edit `.env` and provide the database and Clerk values required by T3 Env:

```env
# Database Configuration
DB_USER=postgres
DB_PASSWORD=your_password
DB_NAME=kore_standards
DB_HOST=localhost
DB_PORT=5432
CLERK_SECRET_KEY=your_clerk_secret_key
CLERK_WEBHOOK_SECRET=your_clerk_webhook_secret
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=your_clerk_publishable_key
NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in
NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL=/
NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL=/
```

> **Note**: The application uses T3 Env to automatically construct the `DATABASE_URL` from these variables.

### 4. Start the PostgreSQL Database

Use Docker Compose to spin up the PostgreSQL container:

```bash
docker compose up -d
```

Verify the database is running:

```bash
docker ps
```

The Compose service is named `db`; use `docker compose ps` and `docker compose logs db` rather than relying on a generated container name.

### 5. Install Dependencies

Install all Node.js packages using pnpm:

```bash
pnpm install --frozen-lockfile
```

### 6. Run Database Migrations

Apply the database schema to your PostgreSQL instance:

```bash
pnpm db:migrate
```

This creates all 8 tables with their relationships, indexes, and constraints.

Apply the complete migration journal through `0007_hiring_events.sql`. Include PDF storage in backup and retention planning. Confirm deployment request limits and test the configured private ClamAV service before opening uploads to the public.

### 7. Start the Development Server

Run the Next.js development server:

```bash
pnpm dev
```

`pnpm dev` runs the project predev hook, which starts PostgreSQL when Docker is available. Run `pnpm inngest` in a second terminal only when exercising background workflows or Clerk webhook synchronization.

Open [http://localhost:3000](http://localhost:3000) in your browser to see the application.

### 8. Verify the Phase 1 baseline

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm test:db
pnpm build
```

`pnpm test` runs the checks that need no database. `pnpm test:db` uses Bash and Docker to create a disposable PostgreSQL 16 container on loopback, migrate it twice, run all tests and remove the container. It leaves the Compose database alone.

For a local production-build check with the Inngest development server, use `INNGEST_DEV=1 pnpm start -H localhost`. Never set this flag in a deployed environment. Configure hosted Inngest signing and event keys there. The Clerk event adapter must pass the unmodified signed webhook body as `raw` and the Svix headers as `headers` to the corresponding `clerk/...` event.

Use stable releases only. Phase 1 advances only after the evidence gates in [ROADMAP.md](./ROADMAP.md) pass.

---

## 🛠️ Development Workflow

### Database Schema Changes

When modifying the database schema:

1. **Edit Schema Files**: Make changes in `src/drizzle/schema/*.ts`
2. **Generate Migration**: Run `pnpm db:generate` to create SQL migration files
3. **Review Migration**: Check `src/drizzle/migrations/*.sql` for accuracy
4. **Apply Migration**: Run `pnpm db:migrate` to apply changes to the database

### Code Organization

```
src/
├── app/                    # Next.js App Router (pages, layouts, routes)
├── drizzle/                # Database layer
│   ├── schema/             # Table definitions (modular approach)
│   ├── migrations/         # SQL migrations (auto-generated)
│   ├── schema.ts           # Central schema export
│   └── db.ts               # Database connection instance
└── data/env/               # Environment configuration with validation
```

### Branching Strategy

- `main` - Production-ready code
- `development` - Integration branch for features
- `feature/*` - Feature development branches
- `bugfix/*` - Bug fix branches

### Commit Conventions

Use conventional commits for clear history:

```
feat: Add user profile page
fix: Resolve login redirect issue
docs: Update README installation steps
refactor: Extract job matching logic to service
```

---

## 🚀 Deployment

### Deploying to Vercel

1. **Push to GitHub**: Ensure your code is pushed to the GitHub repository
2. **Connect to Vercel**:
   - Visit [vercel.com](https://vercel.com/)
   - Import the `kore-standards` repository
3. **Configure Environment Variables**:
   - Add all `.env` variables to Vercel project settings
   - Supply the validated `DB_*` fields for the target database and verify TLS before deployment
4. **Deploy**: Vercel auto-deploys on every push to `main`

### Production Database Setup

For production, use a managed PostgreSQL service:

- [Neon](https://neon.tech/) - Serverless Postgres (recommended for Vercel)
- [Supabase](https://supabase.com/) - PostgreSQL with additional features
- [Railway](https://railway.app/) - Simple database hosting

Run migrations on production:

```bash
pnpm db:migrate
```

---

## 📚 Academic Context

This project is developed using the **Design Science Research (DSR) methodology**, which involves:

1. **Problem Identification**: Analyzing Uganda's fragmented labor market
2. **Objective Definition**: Create a centralized, AI-powered job matching platform
3. **Design & Development**: Building the Kore-Standards platform
4. **Demonstration**: Testing with real users (planned)
5. **Evaluation**: Measuring match quality, user satisfaction, and employer verification effectiveness
6. **Communication**: Publishing findings and disseminating the platform

### Research Objectives

- Measure time-to-shortlist and match quality before making performance claims
- Decrease fraudulent job postings by implementing verification workflows
- Improve job seeker discovery of relevant opportunities in low-bandwidth environments
- Contribute to scholarly understanding of AI applications in emerging labor markets

---

## 🤝 Contributing

As this is an academic project, contributions are currently limited to the team members listed above. However, feedback and suggestions are welcome!

### For Team Members

1. **Create a Feature Branch**: `git checkout -b feature/your-feature-name`
2. **Make Changes**: Follow coding standards and write clear commit messages
3. **Test Locally**: Ensure all features work as expected
4. **Push and Create PR**: Push to GitHub and create a Pull Request to `development`
5. **Code Review**: Wait for at least one team member review before merging

---

## 🐛 Troubleshooting

### Common Issues

#### Database Connection Failed

```
Error: connect ECONNREFUSED 127.0.0.1:5432
```

**Solution**: Ensure Docker Desktop is running and PostgreSQL container is started:

```bash
docker compose up -d
docker ps  # Verify container is running
```

#### Port Already in Use

```
Error: Port 3000 is already in use
```

**Solution**: Kill the process or use a different port:

```bash
lsof -ti:3000 | xargs kill -9  # macOS/Linux
npx kill-port 3000             # Windows
# OR
pnpm dev -- -p 3001            # Use port 3001 instead
```

#### Environment Variables Not Loading

```
Error: DB_USER or CLERK_SECRET_KEY is required
```

**Solution**: Ensure `.env` contains every DB, Clerk, and `NEXT_PUBLIC_CLERK_*` value listed above. Restart the dev server after editing `.env`; never commit the file.

For more troubleshooting help, see [DEV_NOTES.md](./DEV_NOTES.md).

---

## 📄 License

This project is licensed under the **Apache License 2.0** - see the [LICENSE](./LICENSE) file for details.

Copyright 2026 Kore-Standards Development Team (Makerere University Business School)

---

## 📞 Contact

For inquiries about this project:

- **Lead Developer**: Wampamba Festo - [GitHub](https://github.com/Festo-Wampamba)
- **Academic Supervisor**: Ms. Nyesiga Catherine (MUBS Department of Applied Computing & IT)
- **Institution**: [Makerere University Business School](https://mubs.ac.ug/)

---

## Built with ❤️ by MUBS Business Computing Students
