# 02. MongoDB Atlas restoration

**Interim evidence, 27 December 2026**  
**Verdict:** PARTIALLY_VERIFIED — resume action observed; connection unverified

Existing signed-in primary Atlas account: Project 0, Cluster0 originally PAUSED, Free, MongoDB 8.0.34, AWS one region, backups OFF, autoscale OFF, basic support. The owner explicitly approved resume at zero cost. Resume was submitted; UI changed to MONITORING PAUSED with Connect available. Provisioning 0/3 later displayed; banner absent on Database Users reload. No authenticated connection test.

Existing broad administrator deliberately unchanged. Three existing /32 network entries observed; values omitted. New user form staged as civicconnect_staging_app, specific readWrite on civicconnect_staging and restricted to Cluster0; no broad role. Owner reported manual password creation and Add User completed; independent scope/user existence verification blocked by browser runtime missing assets. No local/Render rule added, no DB credentials entered into app/hosting, no cloud DB ping. No data migrated or paid upgrade. UI observation is not cluster persistence proof.
