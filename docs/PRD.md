# NForce Arena -- Product Requirements Document (PRD)

> Source: **NForce Arena PRD v1.0** (converted from the provided PDF for
> use with Claude Code).

## Document Information

  Field             Value
  ----------------- -----------------------------------------
  Product           NForce Arena
  Type              Cricket Tournament Management Platform
  Version           1.0
  Prepared By       NForce One
  Product Sponsor   Naveen
  Tagline           From Requirements to Release Confidence

## Purpose

This PRD defines the product vision, architecture, technology stack,
backend design, database design, MVP scope, roadmap, and migration
strategy for the NForce Arena platform.

------------------------------------------------------------------------

# 1. Product Overview

NForce Arena is a web platform for managing cricket tournaments
end-to-end.

It supports six different user roles while allowing the public to browse
tournaments without authentication.

### Out of Scope for MVP

-   Live scoring
-   Native mobile applications
-   In-app payments
-   AI scheduling
-   Advanced analytics

------------------------------------------------------------------------

# 2. User Roles

  -----------------------------------------------------------------------
  Role              Responsibilities
  ----------------- -----------------------------------------------------
  Platform Admin    Platform management, users, announcements, age rules

  Tournament        Create tournaments, schedule matches, assign umpires
  Organizer         & grounds

  Player            Register, manage profile, view fixtures & stats

  Team Manager      Manage teams and rosters

  Ground Owner      Manage grounds and booking availability

  Umpire            Apply and manage match assignments
  -----------------------------------------------------------------------

Public users can view tournaments, fixtures, standings and player
statistics.

------------------------------------------------------------------------

# 3. Architecture

Modular Monolith Architecture

Components:

-   React + Vite Frontend
-   Node.js Backend
-   PostgreSQL Database
-   Object Storage
-   Email Service

Typical Flow:

1.  Player registers
2.  Frontend calls Backend
3.  JWT validation
4.  Eligibility check
5.  Registration stored
6.  Confirmation email sent
7.  UI updated

------------------------------------------------------------------------

# 4. Technology Stack

  Layer      MVP                            Azure
  ---------- ------------------------------ ------------------------------
  Frontend   React + Vite                   Azure Static Web Apps
  Backend    Node.js (Express/Fastify)      Azure App Service
  Database   PostgreSQL (Neon)              Azure PostgreSQL
  Storage    Cloudflare R2 / Backblaze B2   Azure Blob
  Email      Resend                         Azure Communication Services
  Auth       JWT                            JWT
  CI/CD      GitHub Actions                 GitHub Actions

------------------------------------------------------------------------

# 5. Azure Target Architecture

-   Azure Static Web Apps
-   Azure App Service
-   Azure PostgreSQL
-   Azure Blob Storage
-   Azure Communication Services
-   Azure Key Vault
-   Azure Application Insights

------------------------------------------------------------------------

# 6. Backend Design

Three Layers

1.  API Layer
2.  Service Layer
3.  Repository Layer

Modules

-   Users & Authentication
-   Tournaments
-   Registrations
-   Teams
-   Grounds
-   Bookings
-   Fixtures
-   Umpires
-   Results
-   Notifications

Security

-   JWT Authentication
-   Argon2/Bcrypt
-   Email Verification
-   Password Reset
-   Rate Limiting
-   Role-based Authorization
-   Zod Validation

------------------------------------------------------------------------

# 7. Database Design

Core Tables

-   users
-   roles
-   user_roles
-   tournaments
-   teams
-   team_roster
-   registrations
-   grounds
-   ground_bookings
-   fixtures
-   umpire_assignments
-   results
-   standings
-   notifications
-   audit_log

Critical Constraints

-   No double-booked grounds
-   No double-booked umpires
-   Single active registration
-   Standings always recomputed

------------------------------------------------------------------------

# 8. Functional Flow

1.  Organizer creates tournament
2.  Publish tournament
3.  Players/teams register
4.  Organizer schedules fixtures
5.  Ground owner approves booking
6.  Umpire assigned
7.  Results entered
8.  Notifications sent

------------------------------------------------------------------------

# 9. MVP Scope

Cross Cutting

-   Authentication
-   Email verification
-   RBAC
-   Public pages
-   Notifications
-   Audit Logs

### Platform Admin

-   User management
-   Role management
-   Tournament oversight

### Organizer

-   Tournament CRUD
-   Registration management
-   Fixture scheduling
-   Ground requests
-   Umpire assignment
-   Result entry

### Player

-   Browse tournaments
-   Register
-   View fixtures
-   View statistics

### Team Manager

-   Manage teams
-   Rosters
-   Invitations

### Ground Owner

-   Ground listings
-   Availability
-   Booking approval

### Umpire

-   Apply
-   View assignments

------------------------------------------------------------------------

# 10. Deferred Features

-   Live scoring
-   Payments
-   AI features
-   Prediction
-   Advanced analytics
-   Native mobile app

------------------------------------------------------------------------

# 11. Migration Strategy

Free Tier

-   Neon PostgreSQL
-   Render/Railway
-   Cloudflare R2
-   Resend
-   Vercel

Azure Migration

1.  Provision Azure resources
2.  Migrate PostgreSQL
3.  Copy storage
4.  Switch adapters
5.  Deploy backend
6.  Deploy frontend
7.  DNS cutover
8.  Decommission free-tier

------------------------------------------------------------------------

# Claude Code Development Notes

## Guiding Principles

-   Feature-first architecture
-   Modular monolith
-   TypeScript
-   Clean Architecture
-   Repository pattern
-   Service layer
-   DTO validation
-   Adapter pattern
-   Environment-driven providers

## Success Criteria

-   Complete tournament lifecycle
-   Multi-role authentication
-   Public tournament browsing
-   Manual result management
-   Azure-ready deployment
