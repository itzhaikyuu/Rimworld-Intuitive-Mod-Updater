# RIMU 2.1.0

The Install button should work again.

On 2.0.0 it closed RIMU and then nothing happened. The setup it started refuses to run while RIMU is still open, and it exits as if it had installed anyway, so the update quietly went nowhere. RIMU now leaves a small helper behind that waits for it to actually close, then runs setup. The app comes back on its own.

**If you're on 1.2.1 or 2.0.0, this fix might not reach you. It was tested and successfully updated from v2.0.0 to v2.1.0, mileage may vary.** The updater in those versions is the one that's broken, so if Install does nothing, grab the installer below once by hand. From 2.1.0 on, in-app updates work again.

Also in this release:

- Deleting a mod from the download queue no longer starts the next download behind your back.
- "Sync to RimSort" only shows up when the instance manager you picked is RimSort.
- The Google button in the browser opens Google again instead of reloading the Workshop page.

Nothing else changed, so this one is small on purpose.
