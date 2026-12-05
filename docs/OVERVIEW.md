# ReturnDesk — Product & Operations Overview

ReturnDesk is a customer returns, replacements, and refund operations workspace designed so support teams can intake return tickets, track investigations, make consistent resolution decisions, and keep an unbreakable audit trail from first contact to payout or fulfillment.

- **Live Application:** [https://returndesk-ravi.netlify.app/](https://returndesk-ravi.netlify.app/)
- **Video Walkthrough:** [Watch 2-minute product demo on YouTube](https://youtu.be/nVb3ZEBQ4-k?si=08-EKzLIFJCWw1uO)
- **Source Repository:** [https://github.com/RavikishanSingh/Returndesk](https://github.com/RavikishanSingh/Returndesk)

---

## Why ReturnDesk Exists

Support teams handling physical product returns often struggle with spreadsheets, scattered chat notes, accidental duplicate tickets for the same order, and unclear refund amounts. ReturnDesk solves this by putting the entire lifecycle in one workspace backed by strict server-side rules:

1. **Every ticket follows a clear lifecycle** — nothing skips review or jumps straight to payout.
2. **Every approval locks down a clear outcome** — Refund (with a verified dollar amount), Replacement, or Store Credit.
3. **Every customer conversation stays traceable** — notes and status changes are preserved in a permanent timeline.

---

## Customer-to-Resolution Journey

Every return request receives a sequential reference code (such as `RET-1001`) and moves strictly forward through one of two completion paths:

```mermaid
flowchart LR
    A["Open<br/>(New Request)"] -->|"Start Review"| B["In Review<br/>(Inspection & Verification)"]
    B -->|"Approve<br/>(Requires Resolution)"| C["Approved<br/>(Refund / Replacement / Store Credit)"]
    B -->|"Decline"| D["Rejected<br/>(Final)"]
    C -->|"Mark Fulfilled"| E["Completed<br/>(Final)"]
    A -.->|"Take Off Desk<br/>(Soft Archive)"| F["Removed from Active Queue"]
    D -.->|"Take Off Desk<br/>(Soft Archive)"| F
```

| Stage | What Happens Here | Can Details Be Edited? | Can It Be Taken Off the Desk? |
| :--- | :--- | :--- | :--- |
| **Open** | Request is logged with customer, order, item, quantity, and return reason. | Yes | Yes (archived safely) |
| **In Review** | Agent verifies item details, order eligibility, and inspection notes. | Yes | No |
| **Approved** | Outcome is locked in: **Refund** (`$ > 0`), **Replacement**, or **Store Credit**. | Locked (notes still allowed) | No |
| **Rejected** | Request is declined with internal explanation notes. Final state. | Locked (notes still allowed) | Yes (archived safely) |
| **Completed** | Refund processed or replacement/credit issued. Final state. | Locked (notes still allowed) | No |

---

## Five Built-In Operational Safeguards

ReturnDesk enforces its rules on the server and inside the database so mistakes cannot slip through even if two agents act at once:

1. **Predictable Stage Progression**
   Tickets cannot skip steps (for example, jumping from **Open** directly to **Approved**) and cannot reopen once marked **Rejected** or **Completed**.
2. **Complete Approval Decisions**
   Approving a ticket always requires selecting **Refund**, **Replacement**, or **Store Credit**. Refund approvals require a positive amount, while Replacement and Store Credit approvals disallow refund amounts so financial totals stay accurate.
3. **Duplicate Return Prevention**
   Only one active return request (`Open`, `In Review`, or `Approved`) is allowed per order number and item name at a time. Once an earlier ticket is **Rejected**, **Completed**, or removed, a follow-up request can be raised cleanly.
4. **Post-Decision Record Locking**
   Once a ticket reaches **Approved**, **Rejected**, or **Completed**, customer and item details lock automatically to preserve accountability, while support agents can continue appending internal notes.
5. **Non-Destructive Archive**
   Removing an **Open** or **Rejected** ticket hides it cleanly from active views while preserving the underlying record, notes, and timeline inside PostgreSQL.

---

## Screen-by-Screen Product Tour

### 1. Team Sign-In (`/login`)
Opening the workspace routes first-time visitors to a clean team login screen with one-click agent profiles (**Priya Nair — Support Team Lead**, **Marcus Vance — Returns Specialist**, **Jordan Lee — Customer Care Agent**) or custom sign-in. Selecting a profile attributes every status update and internal note in the activity feed to that agent.

### 2. Dashboard & Live Analytics (`Dashboard` and `Analytics` tabs)
- **Live KPI Cards:** **Active Returns**, **Approval Rate**, **Avg Decision Time**, and **Refund Exposure**.
- **Visual Breakdowns:** 14-day inflow and approval trend chart, resolution mix summary (**Refund** vs **Replacement** vs **Store Credit**), and refund exposure grouped by return reason (**Damaged**, **Wrong Item**, **Size Issue**, **Not As Described**, **Changed Mind**).
- **Recent Activity Feed:** Real-time chronological pulse of creations, transitions, and agent notes across the desk.

### 3. Returns Desk (`Returns Desk` tab)
- **Multi-Faceted Filtering:** Filter simultaneously by stage chips in the sidebar (**All Returns**, **Needs Action**, or individual statuses) and return reason, plus instant debounced search by reference, customer name/email, order number, or item/SKU.
- **Flexible Views:** Switch between a structured table view, a side-by-side **Split Desk** workbench on wide screens, a quick slide-over inspection panel, and mobile cards down to `375px` width.
- **Legal Actions Only:** Every action button only shows moves allowed for that request's current status.

### 4. Request Detail Workspace (`/requests/[id]`)
- **Full Context Card:** Displays customer contact info, order reference, SKU, quantity, return reason, and issue description.
- **Workflow & Resolution Panel:** Guides reviewers through the exact legal next step with clear validation feedback.
- **Append-Only Notes & Audit Timeline:** Every note and automatic system event (`created`, `status_changed`, `details_updated`, `note_added`, `removed`) is timestamped and preserved permanently.

### 5. Productivity Shortcuts & Export
- **Command Palette (`Ctrl + K` / `⌘ + K`):** Search tickets live or jump to status views without touching the mouse.
- **Keyboard Shortcuts:** `/` jumps to search, `Enter` executes search immediately, `N` opens the **New Return Request** modal, `?` opens the **Keyboard Shortcuts** panel (also shown in the workspace footer), and `Escape` closes overlays.
- **CSV Export (`Export CSV`):** Downloads the currently filtered and sorted queue straight from PostgreSQL with spreadsheet formula-injection protection.

---

## Pre-Loaded Sample Workspace

Out of the box, the repository seeds **36 realistic sample records** (**35 active** across all 5 statuses and all 5 return reasons, plus **1 historical soft-removed ticket**), realistic agent notes, and full audit timelines so every workflow and chart works immediately.

---

## Related Documentation

- **[System Architecture & Engineering Decisions](./ARCHITECTURE.md)** — Database constraints, concurrency locking, serverless connection pooling, and design trade-offs.
- **[REST API Reference](./API_REFERENCE.md)** — Endpoints, parameters, payloads, and machine-readable error codes.
- **[Project README](../README.md)** — Local setup, database commands, and deployment guide.
