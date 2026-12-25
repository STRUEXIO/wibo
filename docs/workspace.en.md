# WiBo workshop handbook

[Set up an account, change language or reset your password](getting-started.en.md) · [Boards](#organize-the-workspace) · [Editor](#edit-a-board) · [Workshop](#run-a-workshop) · [Administration](#administer-an-instance)

## Organize the workspace

Choose a team in **Workspace** and open **All boards**. Use **New board** for a blank canvas. For a planning session, choose **Start from a template**, select **Task board (Kanban)** and give your copy a name such as *Launch plan*. The original remains available to other teams.

![English board library with sample projects](images/en/boards.png)

Use **Manage projects** to group related boards. Moving a board into a project keeps its permissions. Select the star on a card to add a personal favorite. Switch to the list when you want to compare modification dates. To import a previous WiBo archive, use **Import board**. For Miro, use **Import from Miro** and follow the prompts for the board and access token.

The library search covers the current team's boards. Use **Search** in the sidebar for a wider search. Enter at least two characters and choose a team or all your teams. Your existing access rights still apply.

![Search across teams](images/en/search.png)

## Choose a starting point

Under **Templates**, filter by category, open a preview and decide whether the layout fits the session. English and German copies use the same structure. A board created from a template keeps the text it was created with, even if a participant changes their interface language.

![Template categories and previews](images/en/templates.png)

For a brainstorming session, open **Ideas workshop**. Write one problem in the first frame. Add ideas on separate sticky notes, group related ideas and move promising candidates to the impact and effort grid. Agree on a small experiment with an owner.

![Ideas workshop with an evaluation grid](images/en/brainstorm.png)

For product discovery, use **Design thinking**. Record observations before writing a problem statement. Choose an idea, sketch a prototype and record what the next test should establish.

![Five steps of a design workshop](images/en/design.png)

## Edit a board

![Kanban board with four columns and editable cards](images/en/board.png)

1. Press **V** to select objects or **H** to pan. Hold **Shift** to select multiple objects. Use **Show all objects** to find content outside the current view.
2. Press **N** and click the canvas to add a sticky note. Double-click to edit. Drag a task into another Kanban column to change its position.
3. Use **T** for text, **P** for freehand strokes and **E** to erase strokes. Use the line and arrow tools to connect ideas. Select an object to inspect its style and alignment options.
4. Press **F** to draw a frame around related objects. Open **Frame overview** to arrange the order of the presentation. If an item cannot be moved, check locks and board permissions.
5. Use **Ctrl/Cmd+K** outside a text field to find actions. Choose with the arrow keys, press **Enter** to run an action or **Esc** to close the list.

![Quick actions with keyboard shortcuts](images/en/commands.png)

Use the plus button for structured content. In a mind map, select a topic and press **Tab** to add a child or **Shift+Enter** for a sibling. Use a table for a rectangular range pasted from a spreadsheet. Use a timeline for work with start and end dates.

![A mind map with branches and child topics](images/en/mindmap.png)

Open **Files** to upload attachments and search by file type. A file can be attached without appearing as an object. Place an image on the canvas if participants need to see it during the workshop. For a PDF, choose the pages to insert. Imported pages are images.

![Board file filters and placement options](images/en/files.png)

## Manage access

Open **Team members** and choose **Add member**. Select the role that matches the person's work. Owners manage membership and guest links. Editors can change content and run workshops. Commenters can discuss work without editing objects. Viewers can read it. Check **Invite → Team permissions** for exceptions on a specific board.

![Team roles and member filters](images/en/team.png)

For an external reviewer, open **Invite → Guest links → New guest link**. Give the link a recognizable name, choose **View only**, set an expiry and copy the link. Anyone who receives it can use it. Share it privately and revoke the link when the review ends.

![Guest link management](images/en/sharing.png)

Test the link in a private window. The status should show **View only**. Guests can use the language supported by their own browser. Board names, participant names, comments and existing sticky notes are shared content and stay unchanged.

![A guest viewing the same board without editing tools](images/en/guest.png)

## Run a workshop

Use **Workshop agenda** to divide the session into frames. Add the expected outcome, owner and time budget for each step. Open the workshop timer and start it when the group is ready. Use raised hands for the speaking queue and reactions for quick feedback.

![Workshop agenda with time slots and instructions](images/en/workshop.png)

For a retrospective, choose the sailboat template. Put helpful factors by the wind, obstacles by the anchor and risks by the rocks. Agree on a destination, then record each action with an owner and due date.

![Sailboat retrospective and action table](images/en/retro.png)

Choose **Dot voting**. Enter a question, set the points per person and the maximum per object. Select 2 to 100 objects or use **Use sticky notes**. For example, give each person five points with a maximum of three per idea. Check the choices before starting. Close the round, discuss the results and put the next action on the board. Guests count per browser and members per account.

![Dot voting with a question and selectable objects](images/en/voting.png)

Choose **Present frames**. Select a transition, show progress as needed and use **Show on second screen** for a projector. Allow pop-ups for the WiBo origin if the window is blocked. Move the second window to the projector and double-click for full screen. Control the session from the first window. Choose **End presentation** to return to the editor.

![Presentation controls and a projected frame](images/en/presentation.png)

## Save and share results

Use **Version history** for a saved board state before a major change. Open **Export board** for a portable copy. Select the entire board or the current selection, choose PNG, SVG or PDF and check the background and resolution. A JSON download references images. Use the board archive to transfer the actual files. Comments, votes and version history are excluded from that archive.

![Board export with file formats and download controls](images/en/export.png)

## Administer an instance

Open the account menu and select **Admin area**. Check **System status** after setup or an upgrade. Review storage, the latest backup and any operational warnings before inviting users.

![System status of a disposable demonstration instance](images/en/administration.png)

- **Appearance** controls branding and the default theme. Users can choose a local theme independently of their language.
- Configure SMTP under **Mail delivery**, send a test message and check the **Outbox** before retrying a failed delivery.
- Configure the destination under **External backup**. Keep the setup key separate from the backup and test restoration in isolation.
- Under **Sign-in**, test single sign-on with a second session before changing access policies. Keep a working administrator login.
- Use **User management** to review access, **Guest links** to remove obsolete invitations and **Activity log** to investigate changes.

### Language troubleshooting

If opening WiBo in another browser changes the language, choose the desired language again in that browser. Private browsing and blocked site storage may prevent the choice from being saved. A server connecting to the API can request English with `Accept-Language: en`. Requests without a supported preference default to German. No extra environment variable or database migration is required.
