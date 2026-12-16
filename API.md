# Demo API

The React UI and API share one loopback origin. JSON requests go under /api. Error responses have an error string and an appropriate HTTP status. Successful deletes and sign-out return 204. This is the contract for the standalone demo.

| Method | Route | Input and effect |
| --- | --- | --- |
| POST | /session | user: fern or wave; sets an HttpOnly SameSite=Strict cookie |
| GET | /session | Returns the current demo identity, or 401 |
| DELETE | /session | Invalidates the server-side session and clears its cookie |
| GET | /groups | Lists groups and current identity's membership |
| POST | /groups | name, up to 80 chars; owner joins automatically |
| PATCH | /groups/:id | name; owner only |
| DELETE | /groups/:id | Owner only; removes group and its posts |
| PUT | /groups/:id/member | member boolean; owners cannot leave |
| GET | /posts | Optional group and saved filters; members only |
| POST | /posts | group and body (max 1,600 chars) |
| PATCH | /posts/:id | body; author only, must still be a member |
| DELETE | /posts/:id | Author only, must still be a member |
| PUT | /posts/:id/mark | kind: likes or saved; on boolean; idempotent |
| POST | /posts/:id/comments | body, up to 800 chars |
| DELETE | /posts/:id/comments/:comment | Author only |

Non-members get 403 when interacting with a group post. Deleting a group discards its posts and associated comments. Saves only appear while the viewer belongs to the post's group. Auth and per-user marks are demonstrated using local synthetic profiles. There is no upload, outbound connection, or personal information.
