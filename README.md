# IT · uinmgm workplace

The IT platform, served at https://uinmgmapp.github.io/it/ (same site as the Application Portal, so the sign-in carries over).

- Access requests: anyone asks for access to a system (for themselves, or a supervisor for their team). It goes to the supervisor, then the system owner, then IT, who marks it granted. Nobody approves their own access; every approval needs two-step sign-in.
- Who has access: the live access register (IT sees all, owners their systems, supervisors their team). IT can record access people already have.
- Systems: the active assets in the Assets platform's "Applications and data" group; the owner is the asset's Responsible person.

Next: quarterly access reviews, change log, and leavers' access, each reported to eGRC.

Data lives in the core Supabase project (uinmgm-core). `src/shared` is copied from `packages/shared` in uinmgmapp/uinmgmapp.github.io. Build: `npm ci && npm run build`. Pushing to main publishes through GitHub Actions (Pages needs the repository to be public).
