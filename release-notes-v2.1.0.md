# RIMU 2.1.0

Updates are dependable again.

Pressing Install used to start setup at the same moment RIMU began closing. Setup refuses to touch an install while the app is still running and exits as if it had finished, so on a slow shutdown the update quietly went nowhere. RIMU now leaves a small helper behind that waits until it has actually closed, then runs setup. The app comes back on its own, like it's supposed to.

If Install still does nothing for you, run the installer below by hand once — that path has no timing to get wrong.

Also in this release:

- Deleting a mod from the download queue no longer starts the next download behind your back.
- "Sync to RimSort" only shows up when RimSort is the instance manager you picked.
