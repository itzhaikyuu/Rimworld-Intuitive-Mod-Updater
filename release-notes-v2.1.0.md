# RIMU 2.1.0

The Install button works again.

On 2.0.0 it closed RIMU and then nothing happened. The setup it started refuses to run while RIMU is still open, and it exits as if it had installed anyway, so the update quietly went nowhere. RIMU now leaves a small helper behind that waits for it to actually close, then opens the setup wizard. Click through it and RIMU comes back.

**If you're on 1.2.1 or 2.0.0, this fix can't reach you.** The updater in those versions is the one that's broken, so grab the installer below once by hand. From 2.1.0 on, in-app updates work again.

Also in this release:

- Deleting a mod from the download queue no longer starts the next download behind your back.
- "Sync to RimSort" only shows up when RimSort is the instance manager you picked.

Nothing else changed, so this one is small on purpose.
