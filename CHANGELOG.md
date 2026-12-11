# Changelog

## 2.0.0

A rebuild of both the API and the web apps.

### Added
- Five Next.js apps in one workspace: single sign-on, Steel, Garments, Retail
  and a separate super admin console.
- New design system, responsive from 375px phones upward.
- Role based access control enforced by the API, with custom roles.
- 30 minute server-side sessions.
- End to end modules for all three businesses, with stock and quantity rules.
- Process line dashboard, record tracing, global search, report builder,
  financial reports, activity log.
- API tests and a CI workflow.

### Security
- Passwords are hashed (they were stored in plain text).
- Admin endpoints require a super admin session (they were open).
- Sign-in is checked by the server (it was checked in the browser).
- `backend/.env`, the data file and `node_modules` are no longer in git. They
  remain in older commits, so treat the old JWT secret and passwords as exposed.

### Changed or removed
- Steel spreadsheet screens were replaced by tables with forms. Pasting rows
  from Excel moved to the **Import** button; calculated columns are now computed
  by the server.
- Not carried over: typing formulas into cells, user-defined custom columns, and
  drag and drop reordering of rows and columns.
- Data from the old demo (browser storage and `database.json`) is not migrated.
