# List pages are cursor trails in the URL

WMS lists turn pages instead of growing with Load more, and the URL says which page is shown. A list keeps the Convex cursor that starts each page after the first under its own query parameter (`?after=a&after=b` is page 3), so one bounded `paginate` call reads any page. A reload, Back, Forward, or a shared link reads the same rows again, and Previous works on a link opened cold.

We considered three other shapes. A page number cannot be read without scanning every earlier row, because Convex has no offset. Index values in the URL with reverse queries would need every list query rewritten, and search indexes cannot run in reverse. Only the current cursor in the URL leaves a shared link with no way back.

The trail grows by about 240 characters per page, measured on a Convex cursor. That stays well under URL limits for the depths staff page through, and First jumps back. A cursor Convex rejects, from a different filter or an edited link, sends the list to its first page. Filters live in the same URL, and changing one drops the trail.

A list the screen already holds in full, such as the client directory or one client's orders, pages by a page number instead (`?page=3`). Offset costs nothing on an array in memory, so the cursor trail buys nothing there, and slicing the whole array keeps in-memory search across every row and the "12 of 148" count exact. A number past the end shows the last page.
