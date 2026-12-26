# Habits development

- Keep the Habits connector standalone, minimum host 0.8.3. Follow the matching components specifications/v1, schemas/v1, SDK and caller matrix. Update both workflow pins together only after upstream publication and review.
- Preserve versioned civil days, immutable habit zones, schedule history and the shared day key. Use one revision for every page of a read. Refuse partial totals. Test leap years, DST, weekday gaps, editing, pause, revocation, concurrency and repeated delivery.
- Project only authorized overview fields in Chat. Keep check-ins on the reviewed prepare and save path. Test partial counts, midnight and repeated delivery.
- Validate migrations on copies, verify counts, identities and versions, retain a backup and never downgrade an incompatible dataset in place. Keep export available after removal.
- Use presentation 4 with complete English and Simplified Chinese dictionaries. No third-party code in the desktop. Keep the runtime source self-contained. Validate the pinned time-zone data using tools/zones.mjs and the date tests.
- Follow README checks in a clean checkout. Test installation and removal only in a disposable debug workspace with synthetic data. Report untested boundaries. Never publish without separate authorization.
