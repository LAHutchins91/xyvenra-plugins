---
name: xyvenra-data
description: Use the xyvenra-data MCP tools to create Xyvenra Data projects and tables, insert and query records with structured filters, manage private files, export JSON snapshots and set env vars. Use when the user wants to store or read app data on Xyvenra Data.
---

# Xyvenra Data

Xyvenra Data is a hosted store. **Projects** contain **tables** with typed columns (`text`, `number`, `boolean`, `json`), and tables hold **records**: JSON objects that get `id`, `created_at` and `updated_at` added automatically. Each project also has private **files**. There is no raw SQL. Every read and write goes through the safe structured API.

## Setup check

If a tool reports a missing or invalid `XYVENRA_API_KEY`, ask the user to create a platform key at https://xyvenra.com/app/keys and set it in the plugin settings. Never ask them to paste it into chat, and never print it.

## Workflow

1. `data_list_projects`. Create one with `data_create_project` only if none fits.
2. `data_list_tables` to learn the column names and types **before** you write. Create a table with `data_create_table`:
   - Table names: lowercase letter first, then up to 47 letters, numbers or underscores.
   - 1 to 24 columns, with names of up to 32 characters.
   - Mark a column `required` only if every record will have it.
3. Insert with `data_create_records`, using `data` for one record or `records` for a batch of up to 250. Fields must match the columns, and each record is at most 16,000 bytes.
4. Query with `data_query_records`:
   - `filter` + `op` + `value`, where `op` is `contains`, `equals`, `not-equals`, `greater-than`, `less-than`, `is-empty` or `is-not-empty`. `greater-than` and `less-than` need a number column. Omit `value` for empty checks.
   - `q` does a text search. `order` is `created_at` (default), `updated_at`, `id` or `field:<column>`, plus `direction`.
   - Pages are up to 100 rows. Follow `next_cursor` with `cursor`. Never combine `cursor` with `offset`.
   - Filters apply to the **latest 250 records** in the account, so say so if the user expects more.
5. Update with `data_update_record`. Pass `expectedUpdatedAt` from your last read. A `409` means someone else changed the record, so re-read and ask.
6. Use `data_list_changes` (`since` = ISO timestamp) to poll recent edits. It is a poll, not a realtime subscription.

## Files, export, env

- `data_files_upload` takes `filePath` or `contentBase64`, up to 1 MB per file and 100 files / 50 MB per account. `data_files_download` with `savePath` writes to disk and never overwrites an existing file.
- `data_export` returns a JSON snapshot of a project's tables and records.
- `data_env_*` stores per-project values. Values are never returned; only names, exposure, and a byte count are shown. There is no way to reveal a value through this plugin.

## Safety

- **Always confirm with the user** before `data_delete_table` (which removes all of the table's records; set `confirm` to the exact table name), `data_delete_record`, `data_files_delete` or `data_env_delete`.
- On a Free plan refusal (`freePlan` in the error), stop and tell the user instead of retrying. A `429` means wait `retryAfterSeconds`.

## Not available through this plugin (yet)

Project auth settings and app users, project API keys (create, rotate, revoke), usage snapshots, storage buckets, grants, functions, cron, realtime, vector search, import and restore, and project rename or delete need browser sign-in or a project-scoped key, not a platform key. Point the user to https://xyvenra.com/app/data for those.
