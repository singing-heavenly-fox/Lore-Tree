# LoreTree Agent Instructions

This project is part of LoreTree. Before making any change, read and follow `../IMPORTANT_RULES.md` in the parent folder. Those rules are mandatory.

Key points:

- Preserve existing localStorage data and `.loretree.json` backup compatibility.
- Only update `src/data/version.ts` and `src/data/changelog.ts` when the user explicitly says so; describe app-facing changes only; never rewrite old entries unless consolidating under a version bump requested by the user.
- Run `npm run build` and `npm run lint` before finishing.
- Add new permanent rules to `../IMPORTANT_RULES.md`.
