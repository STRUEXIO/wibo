# Using the editor

[German original](EDITOR.md) · [Handbook](guide/README.md)

> English reference translated with local machine assistance. The current interface uses German labels. Refer to the linked German original for exact wording.

## Check an unconfirmed timer action

WiBo waits a maximum of 20 seconds for the confirmation of a timer action. If it fails, the server can still have executed the command. WiBo therefore shows a hint and does not automatically repeat the command. Even after a rejected or now inappropriate command, an examination is first necessary.

Choose **Check current timer status**. This only loads the current status and does not change the timer. Only after successful testing are the start, pause, continuation, extension and reset available again. If the load fails, the control remains locked; you can restart the test later. Then, check the displayed time before you consciously perform a new action.

The test note is retained when closing the side area and switching to the presentation. Automatic live updates do not unlock this lock. After successful testing, WiBo returns the keyboard focus to the appropriate timer action, if you have not moved it yourself. After reloading the board, the current server status is loaded regularly; the previous action is not repeated.

## Raise your hand again after reconnecting

If your connection is interrupted while your hand is raised or is about to be raised, a personal note will appear at **Speeches**. On the closed button you recognize him by the exclamation mark. WiBo doesn’t open a menu by itself and doesn’t automatically log back in.

After reconnection, you can expressly **Raise your hand** Choice. As soon as the server confirms your new request to speak, the note disappears; you line up at the back. If you do not want to speak anymore, you can close the note with the cross. That does not change any request to speak. After a hand action, the keyboard focus remains at the action available again, unless you have moved it yourself in the meantime.

During the same board meeting, the notice is also retained in the event of further connection interruptions and when switching to presentation or follow-up view. After reloading or leaving the board, it will not be restored. Those who did not have their own request to speak or who deliberately lower it will not be asked to re-register. Other people do not see this reference.

## Use the keyboard with participants and timers

If you open **Participants** or **Workshop timers** via the menu button via keyboard, WiBo sets the focus directly in the search or the permanent field. If there is no operable input field, the closing button is focused. When opened by mouse, no input field is automatically focused.

**Escape** closes the respective page area and returns to the corresponding menu button. The same applies to the closing button. The selection on the board is retained; stored subscriber filters remain available within the same board session. Close does not start or stop a timer. A timer continuous input that has not yet been started is loaded from the timer or an existing agenda specification when it is reopened as before.

As long as the focus is in one of these two areas, arrow keys, delete, duplicate, and other board short commands do not perform actions on board objects. Normal inputs, selection and clipboard in the input field continue to work. On the board itself, the usual short commands still apply. The timer dialog within the presentation remains operable separately: Escape closes the dialog first and leaves the presentation open.

## Find a participant again

The attendee overview keeps your search, role/activity filters, and those with **Showing other participants** Extended list as long as you have the same board open. In between, you can open the timer or other side areas and return to the previous selection. Also after **Shown area in the board open** You will find the same search criteria when you reopen the subscriber overview. Live changes continue to update the hits.

The Cross **Participant searches empty** Only delete the search text. Role and activity filters remain in place. **Reset subscriber filters** Remove all criteria. Both actions return the keyboard focus to the search field; changed criteria start again with a maximum of 20 entries. After leaving or reloading the board, the overview starts without a filter.

If a person terminates their release while you follow them, they can be removed from the filter. **Shares view** disappear. Upon normal completion of the sequence, the focus then returns to the subscriber search, if the overview is still open. You can adjust the filters there; WiBo does not choose another person as a replacement.

## Group live reactions

Underneath **Reactions → Combining Reactions** You can see current feedback summarized by type. Each line shows an icon, the reaction type and its number. **Including you** characterizes your own reaction. Mit **Show reactions individually** You switch back to the names.

The counters take into account all currently visible reactions, even with more than six connections. After six seconds, a reaction runs out; a new reaction of the same compound replaces the previous one. The figures are not a vote or a course. An additional tab counts as your own connection.

The selection is only for you and will be retained when switching between board, presentation and follow-up view. After leaving or reloading the board, the name view begins again. **Hide the ad for me** hides both representations without influencing other people.

## Search a long speaker queue

If there are more than five requests to speak, **Search for speeches**. You can search by name or place number; several words are considered together, capital/case lettering and accents do not matter. The number next to a hit remains its current position in the entire queue. Search does not change a hand and no order.

If you have contacted, you jump with the target icon **Show your own speech** Directly to your entry. WiBo picks up a search filter, shows more than the first 20 entries if necessary and focuses your line. The jump now takes into account closed or newly raised hands. With the cross next to the search, you reset the filter and stay with the focus in the search field. Search and list size restart when the popover is reopened.

Filtered speeches can also be concluded with the existing workshop rights. No hit only means that the search filter does not find a suitable hand; the remaining queue is preserved.

## Moderate the speaker queue

Underneath **Speeches** people with workshop rights can give a foreign word about the check mark **Speech by ...** Take it out of the queue. This works on the board, during a presentation and in the following view. Your own hand can still be over **Lowering hand** withdraw. Guests can also register with reading rights; workshop rights are necessary to conclude third-party speeches.

The person concerned can see who has completed the speech under requests to speak and can renew the speech. **Raise your hand** Choice. Then she comes back. Other hands remain unchanged. If someone has lowered his hand in the meantime and raised it again, an old click cannot complete this new speech. After missing confirmation, check the current list first; WiBo does not automatically repeat the action.

The queue is still valid per connection and is not stored permanently. A new tab is its own connection. After leaving or reconnecting, you have to report again.

## Control the timer while presenting

Opens at the top of the presentation **Timers** or the current time display the common workshop timer. The presentation remains open, even in the full screen. With workshop rights, you can start, pause, continue, add a minute or reset. Without these rights, the dialogue only shows the current timer status.

If the current section has a planned duration, you can **Taking over the duration of the section** Choice. Only the input is thereby pre-recorded. You must explicitly reset a running or paused timer before a new start. **Starting timers** The selected duration for all starts. Moving slides does not start a timer. Specifications in the presentation dialog only apply until the dialog is closed; they do not change the duration within the frame or an agenda specification previously marked in the board.

Escape first closes the timer dialog and returns the focus to the time display. Arrow keys in the permanent field change the input without changing the slide. After a timer command, the keyboard focus remains at the next matching action. The common timer continues after the closure of the dialogue or presentation.

## Open the board from a shared view

With the target symbol **Shown area in the board open** End the following and open the same area in your own board. In the case of a frame, this is selected and focused; in the case of a free section, the view is taken over and the previous selection is cancelled. An open side panel closes so that the area has space. Editing and commenting are still only possible according to your board rights.

During a pause, you open the paused area, even if the host has already browsed or the release has now ended. A remote frame cannot be opened. **The previous view** After the jump, return to the original neckline. **Ending the consequences** and Escape return as before without jumping. On narrow screens, pause, goal and closing appear as symbols.

## Pause and resume following

If you follow a divided view, you can **Consequences pause** remain on top of the just shown frame or board cutout. The presenting person can continue in the meantime. Mit **Live follow** switch to the currently divided view – even if several slides have been forwarded in the meantime.

The pause concerns only the change of view. Content, frame geometry, instructions and the common timer remain live. You will not receive an unchangeable copy. If a paused frame is removed, a hint appears instead of another frame. If the release ends or the connection to the presenting person ceases, the paused section is retained for reading; **Live follow** is deactivated until the next available release.

The break is only for you and also works with a guest link for viewing. **Ending the consequences** or Escape returns to the unchanged own board view. When followed again, the view starts live again. The pause is not stored permanently and does not change release rights or the common timer.

## Jump from a presented frame to the board

With the target symbol **Open current frame on the board** At the top of the presentation, you finish the presentation and return directly to the frame shown. WiBo closes the side panel, fits the frame into the board surface and selects it. The frame also receives the keyboard focus. Your existing editing rights and object blocks still apply.

**The previous view** leads back to the cutout before this targeted jump. The normal closing via X or Escape does not change the previous section. When leaving the full screen, WiBo waits for the normal window size before it fits the frame. If the frame has been removed in the meantime, the previous view will be preserved and you will receive a hint. As with normal quit, an active release of the presentation view ends; the common timer remains unchanged.

## Locate the current agenda item

In the presentation under **Sections** You will find next to **Current** a target symbol with the caption **Find current section in the list**. It emptys an active search, hides enough hits in 20s increments and scrolls to the current section. This is where the keyboard focus is located. Extended lists are not shortened.

The presentation remains on the same slide, the timer remains unchanged. If the current slide is not yet visible through search or the limited hit list, a note explains the entry. You can then read their guide or choose another section. Escape closes the overview and leads to the button **Sections** back.

## Track progress during a presentation

If you have entered a personal start in the frame overview, the presentation shows the scheduled time of the current section. Underneath **Sections** You can also find these times in the search hits. Missing durations leave the following times open; changes of day are indicated. The start time remains personal and is not transmitted as a common start time to subsequent views.

The summary **From this point:** counts the current and all subsequent sections, their planned minutes and the sections without duration. The current section is fully included. This is a plan, not a countdown or a reading; the common timer remains independent. Search filters do not change this summary or the times.

Flap **Instructions: ...** to read the full text without changing the current slide. Long instructions are scrollable and accessible by keyboard. Only the button of the section changes the slide. Escape first closes the section selection and focuses on **Sections** back. The overview also works in the full screen.

## Export an agenda as text or CSV

In the **Overview of the frame** Open **Exporting the agenda** a preview of the complete process. All existing sections are exported in presentation order, even if you previously filtered the agenda. Choose text file or CSV table and decide whether to include instructions and personal times. Durations are always taken over. Without entered scheduled start, the time option is deactivated. Frame content, attachments, comments and actual timer times are not part of the agenda export.

The preview holds a fixed stand. In the meantime, other people change the process, a hint appears; **Taking over the current process** explicitly update it. This is based on the locally available board content, including possibly unconfirmed changes. Missing durations and thus indeterminate times remain **Open**; change of day appears with **(+1 day)** etc. Personal times have no calendar date and no time zone conversion.

The text file contains a readable section per frame. CSV uses UTF-8 with semicolon and protects formula-like cell values as text. Instructions are preserved in several lines. The preview shows a maximum of 12,000 characters; the download contains the complete expiration with up to 2,000 sections. **Back to the Agenda** receives search and filter and focuses the export button. When the entire panel is closed, the export preview ends; a new entry captures the current status.

## Schedule a workshop

Open the **Overview of the frame** and flap **Schedule times** up. Carry under **Planned start** a time is entered. Based on the presentation order and the planned section durations, WiBo calculates the times next to each frame and the planned end. Search and filters do not change this calculation. Changes in order or duration are considered directly.

If a section lacks the duration, its beginning remains visible, but its end is open. No times are advised for the following sections. Complete the duration over **Planning of the procedure**. Wearing times after midnight **(+1 day)** or the corresponding number of days. It is an expiration without calendar date or time zone conversion.

The start time is your personal planning in the open board and is maintained during the panel change. **Hide times** empties them; reloading or leaving the board also begins without starting time. Other participants do not receive this start time. The section lengths and instructions, on the other hand, remain common board contents. The common timer is still prepared and started separately. People with reading rights can also view their personal timetable; the existing editing rights and blocks apply to change the common section durations.

## Keep the successful pages of a partial PDF import

If a PDF import has been interrupted or only partially confirmed, the open dialog shows the already confirmed page numbers of your current selection. Mit **Insert only ... confirmed page(s)** You can take exactly these pages. WiBo checks the existing files and your editing rights again and uses current file names. Further pages are not uploaded. If one of the selected confirmed files is missing, none of them will be placed.

**Stop test** cancels the check without placement; the confirmed pages remain available in the dialog. An unclear upload confirmation remains blocked, even after a canceled check. Over **Checking files** You can also view stored files. The confirmation status only applies to this open import dialog and is not restored after closing or reloading.

## Preserve file search across panels

In the open board, the search term, file type, usage and sorting are retained when you close the file panel or switch to the timer, for example. Also with **Show more files** Already displayed hits remain available when reopening and updating. If you actually change search, filter or sort, the new hit list will start again with 20 entries. **Reset file filters** removes the search criteria and gets the selected sorting.

**Checking files** After an import, a new check view opens specifically: for images, the latest board images without image object, for PDF imports, all files without search filters. After that, you can narrow down the view further; this search will also be preserved when the panel is changed. Upon leaving the board or reloading, the saved view ends. Search terms are not stored permanently or on the server; the scroll position is also not taken over.

## Find files by preview

Underneath **Files** show board images a small preview next to the name. A chessboard makes transparent areas visible. Click on the miniature or activate it with Enter to open the big preview; once closed, the focus returns. PDFs and other supported files open their preview via the file icon. For files without preview, the download remains available.

**Without image object** designates board images for which neither an active image object nor an image object obtained in the course of the process is present. This makes it easier to find already uploaded, not yet placed pages. Links and PDF originals are not counted in this marking. The existing filter **Use** may restrict the list accordingly.

A failed miniature shows **Miniature not available**. The large preview and other file actions remain achievable. **Update the file list** Also try to reload the miniatures. For PDF files, no page image is generated automatically; you open the PDF preview explicitly.

## Resume a failed PDF import

The opened PDF import remembers confirmed original files and already prepared pages. If a transmission is clearly rejected or the preparation fails, you can **Insert page** Elect again. Already confirmed pages are still used. Only when all selected pages are confirmed, they are placed together.

If the memory confirmation is lost or incomplete, it remains unclear whether a file has already been saved. The dialog then blocks further transmissions. **Checking files** closes the import and shows the latest PDFs and page images without restrictive filters. You can place existing side pictures from there. Start a new import only after this check; this is a new session and can re-create the same pages.

During the transmission, the cancel button is called **Continue import**. Escape and the closing icon also stop first and leave the status visible. An already sent request can already be stored on the server. After that, the dialog can be closed; stored files remain. The progress in the dialog is not permanently stored and is lost when closing or reloading. Each preparation/upload step has 60 seconds of time limit; the side raster is additionally terminated after 30 seconds. Error message and progress are above the action buttons, even on narrow devices.

## Insert pages from an existing PDF

Underneath **Files → File actions → Insert pages** The existing PDF is first checked and loaded again. Meanwhile, you can **Cancel PDF request** Select or close the file panel. This does not insert any pages and does not open an import dialog later. After a reading error, you can explicitly start again. The file list check has 20 seconds, the file retrieval 60 seconds time limit.

After successful loading, the existing page selection opens with the current file name when checking. First **Insert page** Creates the selected page images; the existing original file is not uploaded again. Missing files or now inadequate rights are reported. The PDF must still be open by the PDF reader; the upstream retrieval alone does not yet confirm readable pages.

## Download individual files

The download button in the file list and **Download the file** In the preview show the current call. **Cancel download** terminates it; the closing of the file panel or the preview also cancels the respective download. In the file list, the keyboard focus jumps to Cancel and then returns to the download button. In the event of an error, you can explicitly restart the download. After 60 seconds, a hanging call is terminated.

**Download started** means that the fully loaded file has been transferred to the browser. Location and other queries depend on the browser. From this point onwards, a termination may occur in the download management of the browser. The download uses the filename at startup; a later renaming does not change this ongoing download.

## Resume a file rename

If, after a renaming, it is unclear whether it has been stored, **Check saved names**. Until then, input and storage remain blocked. The checker only reads the current file name. If it already corresponds to the desired name, the draft closes. If the file still bears the previous name, you can save again; in the case of a foreign change first **Load current names** Choice. A failed examination receives the draft and can be repeated. Cancel only discards the draft and does not undo a renaming that may have already been saved.

A renaming started under **Files** It will be retained when you close the panel or switch to the timer. Opening **Files** again to continue with the same input. As long as the name is changed, the **Overview** back to the name field. An unchanged name does not block the board change. **Breaking off renaming** or Escape in the form asks for changes; **Further processing** receives the input, **Draft name rejection** Finish it.

During **File is renamed ...** The process remains blocked even when the panel is changed. If successful, the draft disappears, in the event of an error, it remains with a message. If someone else has renamed the file in the meantime, Saving is blocked. **Load current names** expressly replaces your previous draft with the current name and its revision. After a time limit, first check the actual filename. The design survives panel change, but no forced reloading or closing of the tab.

## Leave a board while editing text

If the text is changed, it remains in the inline editor **Overview** in the board and puts the focus back into the text field. Choose **Takeover**, to insert the text, or **Abortions**, to reject the draft. Also included **Adjust height of text** is considered open until the takeover. A text editor that is only open and unchanged does not block the way back.

As long as changes are saved, the board will also remain open. The waiting message disappears after confirmation; then click again **Overview**. In the event of a memory disturbance, the protection remains. When reloading or closing, WiBo also prompts the browser for a warning for open inline text drafts. A draft is thus not yet stored and cannot be restored from the local scene copy after being forced to leave. This protection does not automatically record all forms of other dialogs.

## Create boards, teams and accounts

**New Board**, **New team** und **Create an account** use unified dialogues. The focus starts in the name/title; Tab remains in the dialogue. Ask them about the change in their behavior and the change in their behavior before they are discarded. Browser Back is also intercepted; when reloading or closing, WiBo uses the browser-supported warning. Designs are only present in the tab's memory.

During the installation, inputs and further installation clicks are blocked. After 20 seconds of no response or an unclear server error, WiBo prompts you to close the dialog and check the list first. There is no automatic repetition attempt; a lack of confirmation does not necessarily mean that nothing has been created.

A new account first receives the instance role **Member**. Team access is then given through the team members. No invitation mail will be sent to this account. The start password is transmitted only for the installation and is not stored in the browser memory. The account may have its password under **My account** change.

## Outgoing mail

In the admin page menu shows **mailout** new board invitations and password help with recipient, trigger, time, shipping deadline, attempts and status. **Waiting** means stored, **is sent** an ongoing test; and **Accepted by the SMTP server** the confirmed handover. An arrival in the inbox has not yet been proven. SMTP test mails from the settings do not appear here.

Select status and with **Updating** Reload; older messages appear in 50s increments. **Try again** is possible for failed, still valid messages after SMTP is re-established. Before confirmation, the addressee and the possibility of double delivery are mentioned. **Cancellation ...** Stops waiting/failed messages after confirmation, but does not revoke the guest or reset link. Already current or accepted mails cannot be recalled here.

When SMTP is disabled, waiting messages remain paused. Reset mails may only be sent within the 30-minute link period; invitations may be sent no more than 24 hours from the request and never beyond the expiration of your guest link. After link revocation, account deactivation or loss of ownership rights, the shipment is stopped. The history covers seven days; message content and links are never displayed in the mailbox.

## Review instance activity

**Current admin guest list:** The first page is automatically updated every 20 seconds, as well as when returning to the tab. Hidden tabs pause regular queries. A note explains when the update pauses because of an open dialog, unapplied filters, or reloaded pages. This way, inputs and your position are maintained. After closing the dialog or applying the filters, the update runs again. When looking through several pages, **Updating** deliberately re-activate the first page and reactivate the regular queries. In the event of a loading error, the last successful status with an error message remains visible; the next query tries again. Process and rights are checked on the server side independently of the display.

**Finding soon-expiring guest links:** Underneath **Invite → Guest links → Show guest links** and **Admin area → guest links → status** standing **Expiration within 7 days** und **Expiration within 30 days** available. Both show only active links up to and including the respective time limit. When selected, **Expiration first** Set; you can change the sorting afterwards. Takes over in the admin area **Applying filters** the selection, on the board it acts directly. Search and guest access can be combined with it. After an extension, the list is reloaded; if the new expiration is outside the time period, the link disappears from this view.

The instructions **Expires within 24 hours** und **Expires within 7 days** complete the exact expiration date. The admin view refers to the displayed loading time; **Updating** Load the current status. Your active/expired counters take into account search and guest access, not the selected expiration period. **Reset** restores active links, all rights and the newest installation first. On the board, the selected sorting is retained during filter resetting. No automatic reminders are sent and no running times are changed independently.

**Change Guest Rights:** On the Board Under **Invitation → Guest links** The shield icon opens the right change. In the admin area stands for active releases **Rights**Also for links from other teams. Choose **Only look**, **Viewing and commenting** or **Processing**Check the comparison and confirm with **Storage of rights**. The selection applies to all guests with this link. Already connected guest views briefly reconnect and load the new rights; on the server side, they immediately take effect. Team rights and other guest links are not changed. Name, link and expiration remain the same. Even older, not yet copyable links support this change. Expired links must be re-created or replaced. In the event of an interim change, update and re-examine the list.

Underneath **Admin area → guest links → history** administrators see the recorded changes of a share. Name, rights and expiration are opposed as a before/after comparison; team, board and acting person correspond to the status at that time. On narrow devices, the values are among each other. **Updating the history** reloads, longer gradients are reloaded in 50s steps.

You will find revoked links about **Activity Log → Link History** again. The search in the log also takes into account the recorded team and board names. The retention is limited to 90 days; older entries without historical details show a corresponding indication. There is no retroactive supplement. The history is only available to administrators and does not contain any usable guest link keys.

The admin area has its own page navigation for design, mail delivery, mail queue, user management, guest links and activity log. Team selection and board navigation will be replaced there. **Working area** leads back to the previous team/board view. The areas are mobile in a two-column menu.

Draft recruitment schemes shall be retained in the event of changes between administrative areas. A point in the page menu and the status above the form indicate unsaved changes. **Rejecting changes** After confirmation, only the opened area is reset to the last loaded/stored state. Saving one area gets the design of the other. The inputs are blocked during ongoing operations.

When leaving the workspace or account, logging out and browser back/forward, you can **Staying here** or **Reject and continue** Choice. Reloading/closing uses the browser warning; its display depends on the browser, especially on mobile devices. Designs including entered SMTP passwords exist exclusively in memory and are not recoverable after a crash.

If there are competing changes, your design will remain intact. **Loading stored status** ask before replacing open designs in both areas. If a request remains unanswered, the waiting message ends after 20 seconds at the latest (test mail: 60 seconds); a missing memory confirmation does not necessarily mean that the server has stored nothing. Then consciously load the stored status and compare it. SMTP tests are only available with saved settings and enabled mail delivery.

Profile menu → Admin area → **Activity log** Shows successful changes to design, SMTP, accounts, administration roles and profiles, and password change/resets. Only active administrators can read it. The display name corresponds to the time of the action; if profile changes, acting old name and new target name are next to each other. In the case of a reset, the person designates the account whose reset link has been redeemed.

Search by person acting or affected account, select event and set a period if necessary. **Applying filters** Select; the end date includes the selected day in your local time zone. **Reset** Show all the events, **Updating** loads new entries. Older entries are made with **A further 50 charges** supplemented. Changes to the past prior to the introduction of the Protocol shall not be added. The display covers 90 days; board content and login attempts are not included.

## Compact menus and presentation

Transparent image regions leave visible objects on the board underneath and the dot grid; semi-transparent regions mix with their actual background. You can still select and move the image within its entire rectangular section, even in transparent places. During loading, a placeholder appears. If a retrieval fails or the browser cannot decode the file as an image, **Image not available.**

In the Selection Tool, a Failed Board Image Provides **Reloading** an. Click or focus the button via tab and press Enter / blank; the board does not have to be reopened for this. The action applies to this image representation. If another placement has successfully reloaded the same source in the meantime, this result is reused; other error place holders remain until their own repetition. Selection, position, blank and undo course are retained. The action is also available for locked images and pure read access because it does not change content. It is blocked during the retrieval. When zooming out strongly, a sufficiently large repeat symbol appears. Other tools and ongoing editing dialogs hide the action. If a request fails, it ends after 20 seconds; if you make another error, you can try again later. Repeat does not repair a corrupted or deleted source file.

Multiple simultaneous displayed placements of the same image source share the retrieval and the local image URL. This also applies when duplicating and opening the blank preview. Removing a copy does not interrupt the remaining images. As soon as the last display is closed, its resources are released; when it is opened later, the source is retrieved fresh.

When opened, WiBo first loads images in the visible board section and up to 200 screen pixels beyond. When moving, zooming, enlarging the window or jumping to search hits, further images are added. Selected images also load outside of the clip; the search and keyboard selection will still find all objects. Once activated images remain available in this board view so that a return does not need a new retrieval. This state is reset only when the display is closed or the image source is changed. Cutting and other previews continue to load their images directly.

Up to four different image sources load at the same time; further requested images follow in sequence. Until then, their cargo space holders remain visible. A failed picture does not stop the others. The call-up time limit of 20 seconds only begins when it is the turn of an image. If you leave the board, unneeded retrievals are cancelled and waiting pictures are removed.

In dialogue **Cutting image** shows a chessboard transparent areas. The pattern is for orientation only and is not stored or exported. PNG/SVG exports retain the alpha channel; for a transparent export background **The background is transparent** Choice. A white export background or underlying board objects remain visible accordingly. PDF pages retain their white page background.

In **Importing images** Miniatures appear before the upload. They are created locally on your device; first **Uploading** transfers the image files. PNG, JPEG and WebP are supported. The preview takes into account the image orientation and transparency recognized by the browser. **Preview not available** leaves the entry still selectable: This can be due to the file or the browser decoder, the actual check is done separately during the upload. You can pre-select the entry. On the other hand, a visible preview does not guarantee that the server will accept the image, for example in animations.

Unselected images remain in the list with their miniature. When switching to the arrangement and back, the local previews are reused; closing the entire import releases them. The uploading/continuing/closing actions remain achievable during scrolling. General Annexes under **Upload files** do not receive an automatic image preview and are not read in for it.

**Place pictures together** Shows real miniatures next to the file names and in the numbered raster preview. With the arrow buttons, you move a selected image before or after the next selected image. By keyboard it works with **Alt + ↑ / ↓**if the focus is on the image box or its arrows. The focus returns to the image box after the shifting. De-selected images retain their list space. The reset icon next to **Columns** restores the file order without changing the selection.

When importing, the order, selection and number of columns remain even after **To the upload list** obtained. Newly reloaded images are added at the back and selected up to the limit of 20 images; previously deliberately de-selected images remain de-selected. Closing the entire import or reloading discards this local design. An unavailable preview image is displayed with a hint; the file name and selection remain operable. Before placing, it is further checked whether the actual board images are available. Miniatures do not change image files or placement sizes. The insertion and back/break actions remain achievable when scrolling at the bottom of the dialog.

On the desktop, you can drag several PNG, JPEG or WebP files together on the drawing surface. The highlighted shelf shows that files can be accepted. With several images, first of all **Importing images**; Until the click on **Uploading** Nothing is transferred. The subsequent arrangement is located around the original storage location, even after the change back to the upload list. A single image is inserted directly as before. Please drag a PDF individually; mixed PDF/image selections, multiple PDFs, folders and unsuitable files will be rejected as an entire selection. Limits: 20 images, 5 MB per file, 50 MB in total. During other processing or without appropriate rights, no new file storage will be accepted. On devices without file drag-and-drop, the image picker remains available.

Underneath **Importing the image** You can select multiple PNG, JPEG or WebP files at once. With 2–20 images opens **Importing images** with the known upload selection. Maximum 5 MB per image and 50 MB in total. After **Uploading** Leading **Arrange uploaded images** for raster preview; there the confirmed images are already selected. First **Place on board** Adds objects. **To the upload list** returns without loss of progress, for example to reload de-selected images. In the event of a partial error, the already confirmed images can be arranged independently thereof. Unclear transmissions are not automatically repeated and are not part of the arrangement.

The server checks the actual image data, normalizes it to WebP and limits it as it does when importing a single image. The imported board images are retained upon cancellation or reversal of the placement; local PNG/JPEG originals are not additionally stored as attachments. Images of the same name will not be replaced. Notes within the upload selection also take into account names that become the same after WebP renaming. File upload rights and rights to create objects are checked separately. Individual images will continue to be inserted directly.

Also included **Ctrl/Cmd + V** takes several PNG, JPEG or WebP images from the clipboard into **Importing images**. Up to 20 images, maximum 5 MB per image and a total of 50 MB; before **Uploading** Stay local. Order and images of the same name are preserved. Then arrange them together and remove them from the board again with an undo step. A single screenshot is inserted directly as before. To insert new images, you need editing and file rights. In text fields as well as during an open editing dialog, the board import does not intervene. Folders, unsupported or incompletely read file selections are rejected. Which files are available when you paste them depends on the browser, operating system and copying program; if only one file is transferred, the rest is transferred via **Insert picture** Selection.

Direct single image import shows WiBo **Image is uploaded...**. The transmission including file reading ends after 60 seconds at the latest with a confirmation or error message. Further individual imports and the change to the overview are waiting for the conclusion. Zoom changes do not shift the originally intended insertion position and do not change its size. If the confirmation is unclear, the image can already be saved: **Files** open, if necessary after **Without image object** Filter and place the file on the board from their action menu. This does not create an unnecessary second upload copy. Even if the placement fails after the upload due to changed rights or ongoing processing, the saved file remains. A browser reload cannot undo an already completed storage.

After an unclear image confirmation or an incomplete cross-board copy leads **Checking files** in the message directly to stored board images **without image object**The latest one first. Old search terms and other filters are removed; the hint gets the keyboard focus. You can place a file from their action menu or arrange several together without uploading them again. If a picture is missing, **Update the file list** or **Reset file filters**: It could have already been placed by someone. The list is a search aid and may also contain older images or images uploaded by others. The normal file entry remains unchanged.

Also included **Place on board** for a single image, first check the current file list. **Image is checked ...** indicates this process. Meanwhile deleted images are not inserted; when renaming, the current name is taken over. During the check, further file actions are blocked. **Closure** discontinues the individual examination and prevents subsequent placement. In the case of missing rights or blocked processing, an understandable message remains visible. The re-check does not re-upload a file.

Underneath **Files** opens the image-plus icon **Place multiple board images**. It takes existing board images from the current filters and their sorting. Choose up to 20 images and a column number from 1 to 5; the numbered preview shows its arrangement with scaled-down images. First **Place on board** Adds new image objects. Existing placements will not be postponed. General image attachments are not included here and must first be read in as a board image via the image import.

The images retain their proportions and are not enlarged. Larger images are usually limited to 480 board points; for extremely narrow images, the minimum edge of one board point protects the aspect ratio. The grid has at least 32 board points apart, lies centrally in the current section and is then jointly selected and fitted. **Reversible** removes the whole placement in one step, **Repeat** restore them. The files are retained. Before takeover, their availability is checked again; if an image is missing, the dialogue remains open without partial placement. The function requires object creation permissions, but no re-upload permissions.

In dialogue **Upload files** You can select individual files from the boxes. **Open votes** and **Select open** changes all not yet saved entries together. Unselected files remain in the list, but are neither read nor sent. After a partial run, you can select them again and with **Continue pending** reloading. Already uploaded files and entries with unclear memory confirmation remain blocked. Even during an ongoing upload, the selection is protected. Failed entries retain their status after being re-selected; only **Failed attempts again** Send them again.

Show hints if a filename already appears in the board or is in the active selection several times. The loaded file list and identically written, Unicode-normalized names are taken into account; contents are not compared. Same-named files are still allowed and do not replace anything. The hints can change after updating the file list, but never change your selections. Detailed explanations are given below: **Notes on uploading**. The previous limits apply to the entire file selection handed over when opening, even if you then de-select individual entries.

The archive symbol under **Files** Open **Download files**. The list handles search, type, use and sorting when opened. Select files individually or take over the first up to 20; further entries can be displayed in 20s. **Repeal of selection** Empty the selection. A maximum of 20 files with a total of 50 MB, then **Download ZIP**. This also works for reading members and guests with valid board access.

Similar files receive name additions in the archive; inadmissible path/file name characters are replaced. The preview shows different ZIP names directly at the selected entry. The board files themselves remain unchanged. The archive bundles original bytes without compression. Progress counts fully loaded files; **Cancel download** finishes the preparation without partial archive. Missing files, changed sizes and denied access also prevent the entire download. Names come from the list when opened; for now renamed files, close the dialog, update the file list and reopen it. The ZIP contains only selected files, no board structure or comments.

Underneath **Files → Add files** up to 20 annexes can be selected together. Before uploading, the full list of file sizes appears; only **Uploading** starts the transmission. Maximum 5 MB per file and 50 MB in total, file names up to 180 characters. Invalid selections are completely rejected. Empty files are allowed; files of the same name are stored as separate attachments and do not replace anything. Images and PDF files are not yet placed on the drawing surface.

The list shows the status for each file. **Stop after this file** completes the current transmission; **Continue pending** Send only open entries. At the first error, the transmission stops. **Failed attempts again** Repeats only uniquely failed files. Bei **Confirmation unclear** Check the file list first: The file may already exist and is not automatically resent. Lost upload rights hold further transmissions. Closing or reloading discards the open queue; already saved files remain.

Underneath **Entry** You can search guest links by name and filter them by status and access. The status selection counts all active or expired links regardless of the search. The sorting symbol offers **Latest first**, **Expiration first** und **Name A–Z**; **Show more guest links** Expands the list in 20-steps. **Reset Guest Link Filters** restores active links with all rights and receives the sorting. The cross in the search only deletes the search text. Replacement (arrows) and revocations (shield with cross) remain directly accessible and still require an explicit confirmation. Detailed explanations are given below: **Guest access information**. Filters do not change access rights.

Underneath **Files** remain preview (eye), download and with placed images **Showing on board** (cross) directly reachable. The crosshair closes the file list, selects all active copies of this image, including locked objects, and matches the view together. Over **The previous view** It's going back. The three-point menu bundles place or insert PDF pages, renaming and deleting; existing deletion blocks still apply.

The filter **Use** Different **Placed on board**, **Only during the period** und **Without image object**. It only counts image objects, no links or PDF originals: “Without image object” does not automatically mean that a file is unused. Search, file type and use can be combined. The sorting icon offers the latest files, name A-Z and largest files. **Reset file filters** receives the sorting and returns the focus to the search.

In the **Board overview** are map/list view, sorting, favorites, project management and updating in a compact toolbar. The sorting icon opens “Last edited” and “Title A–Z”. Under the bar, entries show the active search, project and favorite filters; their cross only removes this filter. **Reset all filters** receives sorting and presentation. The cross in the search field only deletes the search text. On each board card, the eye and pen open the preview or management; the star sets or removes your personal favorite. All symbols have accessible labels and hints when driving over.

After a jump to an object, search hit or in the overview map appears in the zoom bar **The previous view** (Bent back arrow). With this, you go back up to 20 views. The midpoint and zoom remain even after a change in window size. The return does not change any objects and does not change any existing object selection; an active search marker is removed. Free movement and normal zooming do not generate their own history entries. The history only applies to the currently open board and is discarded when reloaded. Plus/Minus zooms around the center of the screen; Undoing remains solely responsible for editing.

Die **Level list** displays the search directly; **Filters** Opens object type, lock status, group, and selection filter. Active filters remain effective when folded in. **Multiple selections** Adds/removes objects without an additional button and also applies on the drawing surface; the cross next to it cancels the entire selection. Arrow up/down as well as Pos1/end switch between the currently displayed object lines, Enter/ blank button selects the focused line. The crosshair shows the object on the board. The object menu (three points, lock or shift symbol in the case of locks) contains the element link and the lock types for processors. **Freely process** unlocked, **Moving only** protects content/size and **Completely block** Also the position. The same options are available in the lock menu of the selection bar.

Mit **Shift + Click** or enabled multiple selection, anchored lines/arrows can also be added to the selection and removed again. A group member selects the entire group; if only a part is selected, the switch first complements the other members. For Tab-focused objects select **Spacecraft** the object together with the group, **Shift + space** Complete or remove it. Completely locked objects remain protected directly on the drawing surface and are accessible via layers. Lines and free moves have an invisible wider hit surface even at small zooms. Empty edges of their selection frames allow clicks to the surface or underlying objects.

**Compounds** shows a series of symbols for start and end: automatically, without symbol, arrow, circle or rhombus. `A` means the previous automatism (starting circle at anchorage, end tip at arrows). Among these, straight/right-angled guidance, direction reversal and detachment of both anchorages are offered directly. For multiple connections, changes apply in common; other selected objects remain unchanged. Reverse direction exchanges endpoints and anchors; the selected start/end symbol rules remain at the respective start/end. Solving anchor receives the currently visible endpoint positions. Both types of blocking prevent these changes. The icons below open the precise endpoint processing for a single connection and the detailed line design. Any direct change can be reversed.

**Arrangements** opens icon groups for left/centre/right, top/centre/bottom, equal distances and level changes. The menu remains open after direct actions. For only one selected object, only levels and suitable detailed actions are available. Alignment requires two, distribute three independent units; a group or frame together with content counts as one unit each. Inappropriate actions are disabled and explained. “Move only” allows for alignment, but no layer change; completely blocked content prevents both. The lower icons open raster arrangement, position/size and scaling. All eight alignment/distribution commands and four level commands are also available in **Quick action** (`Strg/Cmd+K`) searchable.

In the pallet menu, object color and contour color can be changed separately: click on color default, use color selector or use a six-digit hex value with `#` Enter and tick/enter. Different colors of a multiple selection appear as “mixed”. Shapes provide directly filled/transparent, contour width and solid/dashed/dotted lines. A color change does not automatically switch transparent shapes to filled. Text colors use the same palette. Locked elements prevent the fast design, images remain unchanged. Changes count individually in the course; an already existing value does not create an additional undo step.

The tool strip begins with **Importing** (Arrow up): Image, PDF, notes from text/table, mindmap from outline, video and audio. Then follow selection, moving, notebooks, **Text box (T)**, shapes, freehand, lines and frames. Das **Plus** at the bottom opens the special content items: Kanban, Table, Mindmap and Timeline. The tool options for undo/repeat contain multiple selection, latching, insertion from the clipboard and drawing options matching the tool. On narrow displays, the creation tools are in two lines below.

The selection bar is a centered toolbar, the width of which depends on the available actions. Duplication and deletion as well as grouping and group dissolving are directly accessible. The text icon opens font size, bold/italic, alignment and a text color palette; changes are immediate and the menu remains open. Further text options, text editing and height adjustment are below as symbols. The pallet opens object colors and design, the lock the two locks and unlock. Orders and, where appropriate, connections bundle their technical actions. Copy, cut and search/replace are under More. All symbols have labels for auxiliary technologies and hover hints. Escape closes a submenu and resets the focus on its button; Tab moves through its controls. For a new selection, close open submenus.

In the overview, a click on Avatar and Name opens the profile menu with **My account**, personal representation and deregistration. The administrators also see **Admin area** with design, mailing and user management. The personal light/dark/system selection is stored in this browser and takes precedence over the instance specification. The drawing surface remains bright so that stored object and type colors remain readable unchanged.

In the case of a newly created, replaced or reopened guest link, an owner can enter a recipient address and send the link by mail. SMTP shall be set up. The mail uses exactly the displayed rights and the duration of this link; forwarded links give the same access. The copy icon in the guest link list opens a saved link again.

## Saving and reconnecting

If a live connection does not receive messages fast enough, WiBo can temporarily disconnect them. The tab automatically reconnects and reloads the current board and workshop status. The memory display remains decisive for own changes. Short-lived reactions and cursor movements from the interruption are not played afterwards.

Hidden tabs pause regular queries for comments, votes, timers, and open file and guest link lists. When you return, update immediately. The live connection, the saving of own changes and expressly triggered actions remain active; a hidden tab is therefore not completely offline.

Logged-in members will receive a local restore copy in the session memory of this tab for accepted board changes. It belongs to the respective account and board and is removed after confirmed storage. After accidental reloading, WiBo first loads the authorized server status and offers the copy expressly for recovery. Until the decision is made, the drawing surface remains write-protected.

“Restore Changes” checks the server status again. Already saved changes are not duplicated. If an affected element has changed in the meantime, nothing will be transferred from the copy; the copy and its text preview will be preserved. “Secure text” downloads the complete texts of affected elements as a text file, even in the event of conflicts. “Discard local copy ...” requires a second explicit action and does not change the server status.

In the event of a memory error, “Reload with local copy” offers a checked restart of this tab. WiBo rewrites the current copy and reads it back for control. Ongoing storage/transmissions, open edits, sidebars and unsubmitted comments prevent the action. Without reachable servers, the app can only be reopened after the connection has been restored. Normal reloading retains the previous exit protection.

The copy is limited to 2 MB and is offered for recovery up to 24 hours after its last update. It only applies to the same tab and account; there is no promise of restoration when the tab is closed. Guests will not receive this copy. Open dialog drafts, comments and file bytes are not included. Images continue to point to board files. Locked or full browser memory generates a hint; an older copy may be incomplete. This is not a full offline mode: login and server access are required to open and restore.

At the top of the board, WiBo displays open changes, ongoing storage, and missing memory confirmation separately from the live connection. A restored connection alone does not yet confirm any storage. In the event of an error, a message declares the state and shows the last memory confirmation of this open board, if any.

Please leave the tab open with unsaved changes. These changes are only in the running tab and can be lost when closed; there is no permanent offline backup yet. Temporary errors are automatically attempted again with increasing distance. Stuck requests end after 20 seconds. “Retry saving” starts an explicit attempt; during an ongoing request, the action is blocked.

In the case of rejected write accesses, the automatic storage stops. Remedy the cause and then try again. Without open changes, a broken live connection indicates that new changes from other people may still be missing. After reconnection, WiBo matches the board. The existing object-based conflict matching remains unchanged.

## Preview boards without opening them

The board library offers “cards” and a compact “list”. Search, project, favorites and sorting apply to both views and to all boards. Initially, 20 hits will be shown; “Show more boards” will complement the next 20. A new search or filter/sorting change starts again with 20 hits. The view and already extended hit number will remain in the running tab when switching to the editor and returning for this team. A page reload resets these local settings.

“Preview” opens the stored boardstand without starting the editor. It is also available for team members with reading rights. For boards with frames, a single workshop section can be selected under "Preview area". Locked objects are visible; removed objects are omitted. The change date comes from the stored board. An empty board shows a corresponding indication.

The preview draws a maximum of 500 objects per area; for larger boards it indicates the limitation. A single frame can make further content accessible. The entire scene is loaded for geometry so that anchored connections remain correct even with limited drawing. Images initially appear as labeled placeholders. “Load images” loads up to 20 image objects of the displayed area; more remain placeholders. Switching off removes the loaded image views again. A change in area or update switches the image load back off.

This is not a live view. Other people’s changes will only appear after “Update preview” or reopen. “Open board” changes to the editor. A failed charging process can be attempted again; closing remains possible even during charging. Escape closes the preview and returns the focus to its switch, Tab remains in the dialog. When removing a favorite in the favorites filter, the focus returns to the search.

## Navigate long agendas

In the frame overview, “Search Sections” searches for title, instructions, and section number. Multiple words are searched for together; upper case and accents are insignificant. “Filter planning” is limited to sections without a time limit or without instructions. The list initially shows 20 hits, “Show more sections” expands it. Search and filters do not change board content and are reset when the overview is closed.

Numbers, total duration and “min. planned before” always refer to the entire process. Open times are not included; this information is not a time or a running stopwatch. Even under a filter, the arrows move to the actual neighbor in the overall flow. After a filtered shift, the focus is again on the search so that a missing line does not interrupt the keyboard operation. Blocks continue to apply.

“Start Presentation” starts at the first section. “Presentation from here” starts at the selected hit, also with reading rights or with blocked frames. During the presentation, “Sections” opens a searchable overview with duration, instructions preview and marking of the current section. A selection changes directly there and is passed on to the following persons voluntarily. The timer remains independent of it.

The overview also works in the full screen. When opened, the focus is in the search field; Tab remains in the dialog. Escape first closes the overview and returns to the “Sections” switch. Arrow/Home/End keys within the overview do not change slides. Received changes to the frame, order and instructions are taken into account when the dialog is open; your search query is preserved.

## Name and describe custom templates

Open your own team template in the template library and select “Edit name and description”. Editors and owners can store a name of 1–120 characters and a description of up to 500 characters. The description may be empty; leading and terminating spaces shall be removed. Also archived own templates can be edited. Included start templates remain unchangeable.

Objects, images, locks and groups of the template are not changed. Boards already created from this retain their names and contents. The “New Board Title” field is a separate draft and is not overwritten by an automatically received template change.

The library checks the current status in the visible tab every 15 seconds and after returning to the tab. „Update loads it immediately. If someone changes your name, description or archive status during your editing, your draft will stop and save will be locked. „Load current status and replace draft will explicitly take over the newer data; after that you can continue working. Even if a change is only detected during storage, the server prevents overwriting. Esc or “Cancel” closes the dialog without saving; when reloading with a modified design, the browser leave indication takes effect.

Archive and restore use the same change status. In the case of a now modified template, you have to check the newly loaded status and select the desired action again. Templates remain independent snapshots; editing of the template contents or version history is not yet planned.

## Monitor voting and save results

When preparing a point vote, “Search Objects” finds all matching board objects, regardless of capitalization and accents. Several search words must appear in the same label. The list starts with 20 hits and expands. „Selected objects only helps to check the entire selection; a filter change does not select anything. Already selected, now removed objects are explicitly reported and can be removed from the selection before the round starts. Furthermore, 2–100 proposals apply per round and the previous points limits.

During a running round, “Search Suggestions” searches through the labels stored at launch. Editing persons can limit to proposals with or without their own points. The total budget applies across all hits; search filters do not change votes. When a change of voice removes the suggestion from the selected filter, the keyboard focus returns to the search. Stranger points remain hidden until completion. Even distant board objects remain part of the round with their original caption.

Completed results and earlier rounds provide search and filters for proposals with or without points. Ranks and percentages always refer to the complete result: for example, two first places lead to the next rank 3. The percentage refers to the share of all points awarded, not to people. For zero points, it is 0% everywhere.

“Total Result as CSV” downloads all suggestions from this completed round, including zeros, regardless of search filters. The file contains question, round, UTC times, rules, number of people with points, total points, rank, original caption and point share. Individual votes and names of voters are not exported. UTF-8, semicolon and text protection against formula symbols correspond to the discussion export. Current label changes on the board do not replace the historical labels. Search and filters apply only in the open panel.

## Link to an element

Choose a single item and open “Link to this item”. In "Levels and Objects" the link is in the object menu of each line; you can also reach individual group components and completely blocked elements. With read rights, the dialog is also available in the level list and via the quick action “Link to the selected element”. Frames can be linked in the same way. Wait before opening the copy dialog until the board changes are saved.

“Copy link” takes the address into the clipboard. If the automatic copying is not available, you can use the marked link with Ctrl/➳+C or the copy menu. By default, it does not contain guest access: recipients need access via their team account. If you have opened the board via a guest link, you can explicitly activate "Admit existing guest access to the link". Then the same guest access applies, including his rights, term and cancellation option; whoever receives the link can use this access. No new guest link will be created and no term will be extended.

Once opened, the target is adjusted and highlighted in the accessible board without selecting it for changes. You can then navigate freely; incoming changes or a change in size of the window do not jump to the goal again. If the target is changed within the same board, the camera jump waits until the edits and sidebars are closed; a hint explains the link destination that is waiting. If an element is moved, its link remains valid. Deleted or non-existent targets in the selected board show a note and the board overview. Copies receive their own identifiers and therefore their own links. When removed during the copy dialog, the link field is emptied and copying is blocked.

## Edit your contributions

In an open discussion, “Edit Contribution” appears in your clearly assigned contributions. You still need editing rights for the board. Correct the text and select “Save Changes”. Author, creation time and answers are retained; an additional processing time appears for all participants and in the Markdown/CSV export. Even completed discussions allow corrections of own contributions without reopening them.

If the same post is changed in another session, your text will remain in the dialog and save will be blocked. „Load current status and replace draft will explicitly take over the latest version. New replies do not prevent your correction. “Cancel”, Close or Escape discards the editing draft; a change of pages with a modified draft is intercepted by the browser. Designs are not permanently stored.

Accounts are assigned regardless of the display name. Guests use their own HttpOnly browser cookie with a duration of seven days. Without this cookie, for example in another browser or after its deletion/expiration, previous guest contributions can no longer be processed as your own. Contributions from older WiBo booths without a clear author assignment remain readable, but are not editable. There is no change history or restoration of previous text versions.

## Export discussions for follow-up

In the comments section, “Export discussions” opens a file preview. From the list, the current search hits are first selected, from an open discussion their complete course. You can switch to all discussions. The hits include all loaded results, even outside the first list page; answers are always taken in full. Unsent designs, board objects and attachments are not part of the export. Viewers and reading guests can also export the discussions visible to them.

Markdown contains a readable log with status, object reference, author name and UTC time points. Posts are literally in blocks of text so that inserted HTML or Markdown is not interpreted as an active design. CSV contains one line per post including discussion/contribution identifier, uses UTF-8 and semicolon, and receives multiline text. Formula-like cell values get a leading apostrophe as text protection; some table programs show this character.

The export keeps the stand taken over when opened. In the case of new comments or status changes, a note appears. “Accept current loaded status” explicitly renews the preview; offline, only the most recently received status is available. The preview is limited to 12,000 characters, the download contains the entire selected scope. Esc or “Close export” brings you back to the discussions. An export does not change the board.

## Find participants and reduce visual clutter

“Show Participants” provides a search by name or role. Multiple search words must fit together, regardless of capitalization and accents. The role filters show owners, editors or viewers; the activity filters restrict to speeches or voluntarily shared views. Each open tab remains its own connection. “Show more participants” expands the first 20 entries; search is always in the complete list of participants.

Usually, your own connection is first, then names follow in natural order. In the case of ‘with request to speak’, the order of the requests shall apply instead. The position displayed refers to all requests to speak, even if searches or roll filters show only a part. New, terminated and changed connections update the list live.

“To the cursor” centers your current board section once to the last reported position, gets the zoom and does not change selections or objects. Without available cursor position, the action remains deactivated. Alternatively, if the person shares their view, you can use “Follow”. A jump does not start automatic following.

“Show foreign cursors and selections” can be switched off to keep your own screen calmer. This only hides foreign cursors and selection frames on your screen; your own presence remains visible to others. List of participants, requests to speak, reactions and shared views remain available. The setting applies in the open board tab over panel changes and reconnections, but is not permanently stored. Search and filters are reset when the subscriber panel is closed.

## Raise your hand

“Word Messages” shows the order of all hands raised and your own position. “Raise hand” signs in, “Hold hand” pulls the message back. All connected people, including reading guests, can report. The button shows the number and highlights your own active message. Repeated lifting does not shift the place; after lowering and re-lifting, you come to the end.

The message will remain during your connection, even when switching to the frame presentation or following. Closing the menu does not lower the hand. Esc first closes the menu and returns the focus to the request to speak button. Larger lists can be expanded in steps of 20.

Each tab counts as its own connection. Leave, disconnect or revoke the message; after reconnection, you must report again. In the event of an abrupt network failure, the distance can last until the server-side connection check. During the confirmation, the action is locked; if the confirmation is missing, a reminder to try again appears after five seconds. There is no automatic sending after an offline period.

Messages to speak are not stored in scene, export or board stands. Other people cannot lower your hand. Reactions and requests to speak alternately open their menu; local reaction masking does not affect the requests to speak.

## React during a workshop

“Reactions” opens five buttons: approval, applause, good idea, question and wish for a break. All connected people, including reading guests, can respond. The advertisement names the participant and disappears after six seconds. It is also visible when the selection menu is closed and works in frame presentation and follow-up view.

One reaction per compound is allowed for two seconds. A new reaction replaces the previous one of this compound. Further tabs count – as with the existing list of participants – as their own connections. Without a connection, the buttons are deactivated; there is no queue for later sending.

“Hide ad for me” only suppresses your ad; others continue to see sent responses. The setting is retained when switching between board, presentation and episodes and ends when leaving the board. Esc initially closes the open reaction menu without ending the presentation or following. The display does not use movement or noise.

Responses are short responses, not saved comments, votes or permanent requests to speak. They do not appear in exports or in board versions. Question/pause request does not trigger an automatic action. A maximum of six current reactions are displayed with an indication of further reactions.

## Manage files

“Preview” opens supported files directly on the board, even for reading guests. Support is provided for normalized board images, PDFs and UTF-8 files with the endings TXT, MD, CSV, TSV, JSON, LOG, YAML and YML. Other files can still be downloaded. General image attachments are not normalized board images; HTML, SVG, and Office files are not previewed.

For PDFs, scroll through with “Previous Page”, “Next Page” or Page Selection. Images and PDF pages are first fitted in; “Larger view” allows the reading of details in a scrollable and keyboard-operable area. “Fitting the whole page” resets the view. “Show page text” makes the readable text additionally selectable. Its order may differ from the layout; scans without text recognition may not contain text. The PDF preview supports a maximum of 200 pages and 5 MB. Password protected or unreadable PDFs can be downloaded and opened locally. The preview does not take pages into the board.

Text previews show a maximum of 100 KB and 1,000 lines, with an explicit abbreviation note. Markdown, links and HTML remain literal text. Invalid UTF-8 and binary data are rejected with a hint. Read PDF page text is limited to 100,000 characters. For full content, “Download file” is available.

Esc or “Close Preview” returns to the file list. “Reload Preview” attempts to read again; ongoing loading is canceled when closed. Live renamings update the displayed name. If the file is missing after a list update, its contents disappear from the preview. Already loaded content can remain visible in the case of a disconnected connection until the next successful rights/list check.

“Rename” opens an input field for the name without an ending and shows the full new filename. The existing ending is retained; files without ending remain without ending. In total, a maximum of 180 characters are allowed, no path/control signs or characters such as `:`, `*`, `?`, `"`, `<`, `>` und `|`. Owners and processors, including processing guests, are allowed to rename; reading guests will see the updated names.

“Save Names” or Enter handles the change for everyone on the board. Esc or “Cancel renaming” discards the local design and leads back to the trigger. The draft is valid only in the open file panel. If someone now changes the same name, your draft remains visible, save is blocked and “Load current names” replaces it explicitly with the current status. A file that has been removed in the meantime cannot be saved. Active search and sorting continue to apply; a renamed file can thus disappear from the search result.

The change affects only the file name: content, identifier, file size, date and already placed images are preserved. Existing image captions on the board, PDF page titles and independent copies in templates or board stands will not be renamed. Images used may be renamed, but remain protected from deletion. If a file is renamed when the deletion confirmation is open, you must cancel the confirmation and reopen it with the current name.

“Files” opens all attachments and board images of this board. Anyone with board access can download them; editors and owners can upload, place board images, import PDF pages, and delete unused files. An upload must not exceed 5 MB. During a file action, the bar shows the ongoing operation and prevents duplicate actions.

Name search combines several literal search words and unifies upper/lower case and accents. Filter by board images, PDF files or other attachments; sort by timeliness, name or size. Initially, 20 files appear, the search always takes into account the entire loaded list. Sizes in the overview refer to all files of the board. The list updates live with changes, when reconnecting, when returning to the browser window, and every 15 seconds.

“Board images” are already tested and normalized images from the image import. As a result, a PNG as a general appendix does not automatically become a placeable board image. PDF files are offered based on their ending and checked on the existing import. “Insert pages” still opens the page selection; it does not insert all pages without asking.

For board images, the list shows visible image objects and removed image objects stored for recovery. Both prevent file deletion. For other files, “Delete ...” first opens a confirmation with a filename. “Cancel it” or Esc closes it without modification; only “Delete it” removes the file for everyone. The server-side check remains important, even if other people now place a picture. General appendices do not have a trash.

## Find a discussion

The comment bar offers “Browse discussions”. It searches through all posts including answers, the author names saved when writing, and the current text of the associated element. Capitalisation and accents will be standardised. Multiple search words must occur within the same discussion; they may be distributed over multiple posts or the object reference. search signs such as: `.*` They are treated literally.

Select the status with “Open”, “Done” or “All”. The numbers already take into account search and reference. „Discussion reference is limited to the entire board or exactly the selected element. Without a single selection, the selection filter does not provide any hits and shows a hint. Comments on removed items remain findable via their post text and “object removed”.

The list shows a suitable answer including author and reference, even if the search word is not in the first post. When opened, the first matching post is focused; “To the first search hit” jumps there again. The return to the list gets filters and searches, unsent comment/response drafts remain in the existing design memory. Closing the entire comment bar resets the list filters.

In the case of long lists, 20 discussions initially appear. “Show further discussions” expands the ad; the search is always carried out in all loaded discussions. New posts and status changes update the results live. Viewers can search and read, their writing rights do not change.

## Recover from a loading failure

After an update or a discontinued module download, “Function not available” may appear. The board remains open. “Reload function” attempts this function again; “Back to the board” closes the message and allows it to continue working. For guest releases, the note appears directly in the sidebar.

If the attempt again does not help, “Reload page” loads the current app version. Prior to this, ongoing processes, open edits and unsubmitted draft comments are checked. Complete and close other dialogs/sidebars first; accept or discard prepared timer times. Unstored board changes must be successfully confirmed. If the state changes during saving, the page remains open and explains the reason. There is no automatic reload.

The protection receives the running board state in the event of faults of recharged functions. It is not a permanent offline backup. In the event of a display error within an already open function, its own inputs, which have not yet been accepted, may be lost; this is indicated by the message. Manual reloading via the browser remains outside this targeted check.

## Plan the workshop agenda

The “frame overview” is also the agenda. Each frame is a section in the saved presentation order. The overview shows the sum of the planned minutes and the number of sections without time limit; the actual duration of the workshop is not measured. The existing arrows continue to change only the presentation order, not the levels on the screen.

Choose “Plan Schedule of Schedule” for a frame – in the overview or after selection on the board. A whole duration of 1-120 minutes and a manual of up to 2,000 characters enter. Empty fields remove the corresponding information. The guide is clear text with line breaks and **visible to all with board access, including guests**. It is not a private moderation note. Titles will continue to be changed via text editing.

Both element blocks prevent a change in planning. If WiBo receives a change in a field in the meantime that you also want to change, the draft remains open with conflict notice. Changes to untouched fields, such as the title, the position or an unedited time default, will be retained. Saving both data is a common undo step. Newly added metadata does not require database migration; older browser clients reload after the update.

“Prepare time in the timer” takes over the currently stored section time as a local proposal in the timer area. The proposal shows the section title and remains a snapshot, even if the agenda is changed later. Only “Start timer” changes the common timer. If a time is already running or it has been paused, it is preserved; for the new start it must be deliberately reset. „discard default only removes the local proposal. The time preparation is also possible for a locked frame, since it does not change the frame. The started timer is not permanently linked to the section.

Instructions can be unfolded in the agenda, presentation and following a split frame view; longer texts can be scrolled and focused by keyboard. With a freely shared board section, there is no single section guide. Moving slides does not start or end a timer. Copies, templates and stored board versions receive the planning. SVG/PNG only show the board content and do not contain these additional agenda details.

## Quick actions

The command icon in the board footboard or **Ctrl/Cmd+K** Opens “Quick Actions”. The abbreviation applies outside of text input and only if no other editing dialog or drag operation is open. Tools, views, workshop areas and frequent selection actions can be reached in one place. The previous selection is retained when opening and breaking off.

Search for names or multiple terms, such as “raster”, “pen”, “levels” or “replace text”. Capitals and accents are irrelevant for this action search; some common synonyms are stored. A fully entered action name shows exactly this action, even if it is currently blocked. The search searches the functions, not the board contents. Arrow up/down changes cyclically between available hits, Enter performs. Ctrl/Cmd+Pos1/End selects the first/last available hit. Esc closes without action. Alternatively, tap an entry or use the Run button.

Unavailable actions remain visible and name the reason, for example lack of selection, lack of writing rights, locks or lack of own history. The list responds to received live changes and checks again before execution. Readers continue to reach views, workshop ads and already saved element links; writing actions remain blocked. Grid arrangement takes into account independent groups/frames, duplicating also blocked frame contents. For import and extensive processing, the appropriate existing dialog opens. Direct actions such as grouping or locking use the same history as the previous buttons.

Displayed abbreviations refer to existing editor commands. There are no freely available buttons, macros or system-wide command searches yet. Presentation and follow-up view keep their own controls; the menu is not opened there.

## Find and replace

Open “Browse Board” and select “Search and Replace.” Alternatively, use the button in the selector bar, where “selection” is preset. The area can be changed in dialogue. Notes, text, shapes, frame headings, connection labels and image descriptions are recorded. For selected frames, only the title is replaced; contained objects must be additionally selected. Freihand, web addresses, comments and file names remain outside of the search.

Complete “Search for” and “Replace with”. The search is literal, even for special characters, spaces and line breaks. By default, upper case/case lettering is ignored; the option switches to accurate spelling. Unlike the navigating board search, there is no accent normalization or division into search words. An empty replacement removes the locations. There are no regular expressions or special substitute variables.

The preview shows previous and new texts as well as the number of references and actually changed elements. Modified texts come first. 20 previews can be displayed up to a maximum of 200; the count covers the entire selected area. Texts are scrollable within their preview if necessary. “Replace all” takes a maximum of 200 changed elements in a common undo step. Identical replacement does not create a change. Both blocking modes block affected changes, but are not objected to for unchanged texts. Excessive results over 5,000 characters prevent the entire action.

The dialog uses the stand when opening. Newly added elements or only then suitable texts require reopening. If a text to be modified has now been edited, its element has been removed or blocked, the draft remains open with a hint and no text is replaced. Untouched current positions, sizes, design and links are preserved. The size is not automatically adjusted to new texts; then use “Adjust height to text”. The function is only available with write privileges.

## Link elements

Select a single item and use “Add Link”. A complete address with `https://` or `http://` Enter and save. All object types can carry a link, including images, frames, and connections. The address is shared with anyone who can read the board; the landing page retains its own access rights. WiBo does not load the landing page in the background and does not create a website preview.

In the selection mode, a link marker appears above linked elements, the size of which remains the same when zooming. Click or open via tab and enter/blank button. The dialog shows hostname and full saved address. Open saved link opens it in a new tab. Guests and viewers can also use this path. The marking does not start a drawing or shifting gesture. No link markings are currently displayed in the presentation and follow-up view.

With “Edit Link” the destination can be changed. “Remove Link” emptys the field; only “Save” actually removes the link. Canceling rejects the draft. Text, position, size and design remain unchanged. An undo undoes the link change or distance. Both locking modes prevent changes, opening remains possible. A now changed link leads to a conflict indication and remains.

Addresses must be no more than 2,048 characters long, contain no embedded credentials or control characters, and must be absolute HTTP/HTTPS web addresses. Other protocols such as `javascript:`, `file:` und `mailto:` are not supported. Hostnames and necessary URL encoding are normalized during storage. The link goal is plain text, not HTML.

Duplicates, object clipboards, templates and stored board versions keep the absolute link unchanged. Links to other WiBo boards do not receive new shares and are not bent to a new board when copied. Copy design does not transmit links. JSON contains the address; PNG and SVG remain static representations without link markings or clickable references. After an update, older open clients must be reloaded.

## Refine a selection

Select multiple objects and open “Clean Selection”. At least two independent units are required; an entire group or frame together with content counts as one unit. The preview numbers these units in the previous and planned arrangement. The numbers are only orientation in the dialog and are not stored on the board.

Select column number and column/line spacing. 1 column gives a vertical list, as many columns as units in a horizontal row (maximum 20 columns). Distances range from 0 to 1,000 board points. According to the previous Y-position, the action first sorts from top to bottom, from left to right at the same height; from left to right at the same X-position, from top to bottom at the same level. The sequence is then set to the grid line by line. Each new action sorts again according to the then current positions.

The upper left corner of the entire previous selection remains fixed. The widest unit determines the width of its column, the highest the height of its row; smaller units are at the top left of its cell. Therefore, the visible distances of smaller elements can be greater than the set minimum distance. Object sizes, texts and design are preserved. Groups and spatially contained frame contents are moved together, common contents only once. Unselected neighboring objects are not displaced; the grid can superimpose such objects or externally lying frames.

Connected lines do not count as independent grid cells and follow their target anchors. With lines connected only on one side, the free end remains at its previous position. Free lines can be arranged as a separate unit. Fully locked elements in the selection, including indirect frame/group content, block the action.

Up to 200 elements involved are possible. The preview does not change the board yet. “Cleaning up” takes over all movements with an undo step. Already identical arrangements do not produce a step. If positions, sizes, grouping or frame contents have been changed in the meantime, the draft shall remain open with a note; please close and reopen. Untouched current texts, colors and layers are preserved. The positions are checked for the board limits.

## Copy and apply styles

Select a single text element, shape, free hand stroke or link and use “Copy Design”. Then select one or more destinations and open “Transfer Design”. The copied values remain available in the same tab when switching to another board; reloading deletes this local design store. The normal object/system clipboard is not changed. Blocked sources can also be used as templates.

In the dialog filling, text design, contour and connection symbols separately switch on or off. The ranges of the source are offered; target figures show how many elements support the respective range. Unsuitable areas are deactivated. A rectangle can, for example, transmit text and filling to adhesive notes and its contour to free hand strokes. Images and frames are not design goals. Selected group members are individually designed according to their type; spatial frame content is not automatically included.

Text design includes size, bold/italic, color and both alignments. Content and dimensions are retained; larger font may still require subsequent height adjustment. Transparency applies exclusively to geometric shapes: An adhesion note takes over the stored filling ink, while the filling ink of a copied adhesion note receives the transparency setting of a target shape. Connection symbols retain their start/end roles, including “Automatic”; bindings and lines are not transmitted.

“Transmit” takes over the selected areas together with an undo step. Already identical values do not produce any change. Up to 200 selected elements are possible. A locked affected target prevents the entire transmission. If selected target properties are changed in the meantime, the draft remains open with conflict indication. Other current content and properties are retained. The source is a fixed copy from the time of copying; later source changes require copying again.

## Outlines, transparent shapes and pen presets

Select rectangles, ellipses, rhombuses, free hand strokes or connections and open “contour and filling”. Contour widths from 1 to 12 boarding points in half steps, solid/dashed/dotted lines and contour color are available. The preview shows the first selected element. In the case of multiple selection, only actually changed properties are adopted; mixed values are otherwise preserved. Notes, free texts, pictures and frames are omitted.

“Form filling → Transparent” removes only the colored surface of rectangles, ellipses and rhombuses. Text and contour remain visible; “With color” represents the stored filler color again. The transparent inner surface remains accessible for selection and displacement. In a mixed selection, the filling concerns only geometric shapes. The contour and filling form a common undo step. Both blocking modes prevent the design. For already received changes to an edited property, the design remains open with conflict notice; other current properties remain.

With active hands-free tool opens “set pen” width, pattern and color for **New** Strikes. These specifications apply locally for the current board meeting and are reset when reloading/departing. The specification itself does not produce an undo step; drawn lines retain their stored design. Edit existing strokes about the selection. The bar eraser also takes into account thicker bars; dashed/dotted free hand is still struck along the entire geometric course including the gaps.

Board, presentation, SVG and PNG use the same contours and fillings. Existing objects retain their widths without explicit design: Forms 2, Freihand 3, connections 2.5 points. Opacity levels, profiles, pressure sensitivity and stored personal tool profiles are not yet available.

## Freehand drawing and erasing strokes

Select "Free Hand (P)" and draw. The pen remains active for further strokes; V changes to the selection. “Smoothing” in the upper toolbar smooths new strokes and is initially switched on. Existing strokes are not changed. A click creates a point. Long movements retain the beginning and end; when the limit of 2,048 points is reached, older intermediate points are thinned out. This can reduce details of long strokes. Smoothing and saved points apply identically on the board and in export.

“Whistle-eraser (E)” removes whole free hand strokes. Its circle has a radius of twelve screen pixels, regardless of the zoom; the line width counts on the hit. Swipe marks hits transparently, letting go takes over the entire gesture as an undo step. Esc, loss of focus, pointer termination, or a second touch discard the preview. The eraser then remains active. Touching erased surfaces does not remove notes, shapes, images or connections.

Both locking modes protect strokes from the eraser. In groups, only the hit free hand stroke is removed, other group members remain. The hit evaluation follows the geometric line profile, including sections concealed by other objects; it is not a pixel-by-pixel erasure. Up to 200 strokes can be removed with one gesture. If a pre-marked stroke has been changed or blocked in the meantime, the whole gesture is rejected. Already deleted lines are skipped. Undo restores removed strokes, unless they have been changed elsewhere since the erasure command. For only keyboard-based removal, continue to use layer list/selection and delete.

During a running drawing/erasing gesture, the mouse wheel does not change the zoom. Pressure sensitivity, partial erasure and device-specific palm recognition have not yet been implemented.

## Adjust text height

Select notes, free text or text-bearing forms and use “Adjust height to text”. The action adjusts the height once to the full text at the existing width. The upper edge and the X position are retained. Short texts can shrink the element, long texts enlarge it. The font size, bold/italic, changes and the inner text area of a rhombus are taken into account. Empty text keeps at least one line of space. Other selected object types are not edited; up to 200 text elements can be adjusted simultaneously.

Alternatively, activate the checkbox of the same name in the text editor. “Accept” or Ctrl/➳+Enter saves text and height together; an undo restores both. The checkbox is off the next time it opens. Without it, the previous height remains unchanged. If changes to text, size or font have already been received, the draft remains open with a conflict notice. Positions and untouched current characteristics are obtained.

Both blocking modes prevent size changes. Too narrow elements must first be widened; if the content is more than 10,000 board points in height, the entire action is rejected. Repeated adjustment with unchanged result does not produce an undo step. Connected lines automatically follow their target edges.

The action does not rearrange neighbors and does not enlarge surrounding frames. Growing content can therefore protrude beyond a frame or overlay neighboring objects; groups retain their affiliation. It is not a permanently automatic size change. The measurement also takes into account the SVG/PNG export; font substitutes on other devices can still cause different changes.

Keyboard Selection on the Board: Tab moves the visible focus without unlocking the existing selection. Spacebar selects the focused object, Shift+Spacebar completes it for selection. Enter opens the text editor for editable objects.

## Draw lines and arrows

Select one or more connections and open “Design lines”. In a mixed selection, only the included lines/arrows are edited; other object types remain unchanged. Line width from 1 to 12 boarding points in 0.5 increments and line patterns of solid, dashed or dotted. Line/point distances adapt to the width. The contour color remains adjustable via the existing selection bar.

Start and end independently have the options Automatic, Without, Arrow, Circle and Rhombus. Automatically corresponds to the previous behavior: a circle at the anchored start and a tip at the end of an arrow object. A line automatically has no end-point. Explicit symbols are preserved when releasing/setting anchors. In the case of “reverse direction”, the start symbol remains at the new start and the end symbol at the new end; for example, the direction of an explicit end tip changes with it. Symbol sizes are fixed and do not become larger by a thicker line.

The preview shows the first selected connection in an example geometry (start left, end right). Mixed values are indicated. Only properties changed in the dialog are transferred to all selected connections; “Standard Design” sets all four properties to their automatic default values. Cancel/Esc discards the draft, adopting is a common undo step. Both blocking modes prevent the design. Already received changes to the same property result in a conflict indication; other current object fields are retained.

Design is preserved in live views, presentations, copies, templates, stored board versions and SVG/PNG export. Existing boards do not require migration. After an app update, reload open browser pages so that all participants know the new scene fields. The design currently applies to lines and arrows, not to shape contours or free hand.

## Label lines and arrows

Select a connection and open “Edit caption”. Alternatively, double-click the connection or its caption; with keyboard focus, Enter opens the text editor. Enter text and use “Accept” or Ctrl/➳+Enter. Esc or “Cancel” discards the draft. Blank text removes the visible label, the connection is preserved.

The label is automatically in the middle of the actual line path. In the case of rectangular connections, the entire route counts; it is not necessarily the middle between the end points. It follows changes in the route and the target objects, remains horizontal and is shown on a white background. The display uses a fixed font size of 16 board points and up to three lines. Longer texts get “...” at the end; up to 5,000 characters remain completely stored and accessible in the text editor. Search function, layer list, copies, templates, and saved board versions continue to use this full text. Individual type design and freely displaceable inscriptions are not yet provided.

Board and PNG/SVG export use the same layout. Selection and export limits include labeling, even on very short lines. It thus also counts as visible extension in frame assignment and selection. The stored connection points do not change due to inscription. With proportional scaling, the fixed label size is retained.

A takeover is an undo/redo step. Both blocking modes protect the text. If someone changes the text during your draft, your draft will remain open with a conflict message; copy it if necessary and reopen the edit with the current status. Intermediate changes to position, color, lines or anchors are retained. This protection also applies to notebooks, image descriptions and frame titles. The check concerns already received changes, not atomic simultaneous serverwrites.

## Find layers and search groups

"Levels and Objects" opens the list from front to back. "Find Objects" searches the full object text, the German object type, block status and group numbers. Several search words must all occur; capital/case not matter. Object type, lock status, group and “Selected objects only” can be combined in addition. “Both lock modes” find completely locked and only displaceable elements. The filters only affect the list and do not hide anything on the board.

The group buttons under an object show the path from the outside to the inside. A click restricts the list to that group, including its subgroups. “Select the entire group...” selects all remaining members of that group, even if search text or blocking filters hide any of them. The hit display explicitly mentions filtered selections. Group numbers are guides, not editable names; order changes or deletion of objects do not re-number existing groups.

Clicking on an object line selects exactly this element, even within a group or when completely locked. Switchover, Ctrl/➳ or the multiple selection switch complements the selection or elements already selected remotely. In a group, all members are supplemented; only when all are already selected, they are removed together. The Target Cross button “Show to Board” selects the single object, closes the list, and adjusts the view to it. This does not lift a lock.

The list starts with a maximum of 100 lines. “Show more ...” loads the next 100; search and group selection take into account the entire board from the start. “Reset filters” resets only the filters and line boundary, not the selection. Live changes update hits, groups and block ads. When the list is closed, their local filters are discarded.

“Search and filter” can be folded down to create more space for objects on small screens. Active filters are retained and marked in the heading. Esc within the list closes it and resets the keyboard focus to the layer button. “Point to Board” switches to the selection tool and sets the focus directly to the object in question.

## Edit endpoints precisely

Select a line or arrow and open “Edit endpoints”. Start X/Y and end X/Y are coordinates in board points, regardless of zoom. Free endpoints allow decimal values between −1,000,000 and 1,000,000. The connection shall not exceed 10,000 boarding points per axle. Horizontal and vertical connections remain precisely aligned; the stored boundary is technically at least one boarding point large.

Bound endpoints show the target designation and the anchor side; their coordinates remain blocked at first. “Solve starting anchor” or “Solve end anchor” only releases this endpoint. Without any further change in numbers, it remains in its visible position. If the check mark is removed again before the transfer, the associated coordinates are reset to the status when opened. The other anchor remains. New anchors can be set in dialogue via the round endpoint handles on the screen or the target selection.

Activate “Start: Bind to Object” or “End: Bind to Object” for a free endpoint. For an existing anchor, the option is “Change target or page”. Filter by text and German object type with “Search target”, then select a target object and top/right/bottom/left. The armature lies in the middle of the respective boundary edge. Notes, text, shapes and images are allowed; frames, free hand strokes and connections are not targets to choose from. Locked targets are allowed and remain unchanged. Designations contain type and position to better distinguish objects of the same name.

The search takes into account all suitable objects, shows a maximum of 80 hits and, if necessary, the already selected target. The choice is retained for another search text. Target and side can be changed independently for both ends; the deactivated coordinates show the current target position. Motion or resizing of a newly selected target updates the preview and is taken into account when adopting. If it is deleted or unsuitable, another destination must be chosen. Unselecting the destination option returns to the previous endpoint design; the board remains unchanged until “Accept”. Reversal then swap both ends including their chosen anchor.

“Reverse direction” is reversed when taking start and end, including their ties. For arrows, the top changes sides; the four input fields show the original order until the transfer. "Line guidance" offers straight or right-angled. The displayed direct distance and angle refer to the design, including a pre-marked reversal. Angles count in the clockwise direction: 0° right, 90° below. In the case of rectangular connections, the direct distance is not the length of the drawn route. Angle and length are currently displays, not input fields.

Only actually processed values are taken over. An untouched endpoint assumes current coordinates or continues to follow its now shifted destination. Already received competing changes to an edited value or anchor stop the takeover with a hint. Anchor solution and reversal additionally check both axes of the affected endpoint. Close the dialogue in the event of conflicts and reopen it with the current status. Both lock modes prevent endpoint, direction and routing changes.

Adopt is a common undo/redo step and fits the view to the connection. Esc/Cancel discards the draft. On the smartphone, the start and end are among each other; actions and information can be reached by vertical scrolling. Original coordinates are a snapshot when opened; newly selected target anchors show their current state, while untouched anchors also follow their current targets when stored. Replacing a previous target checks both source coordinates and the original anchor for interim changes.

## Scale frames and groups together

Select multiple elements, a group or a frame and open “Scale Selection”. The dialogue takes into account complete logical groups and spatially contained frame content. The number displayed contains each element once, even if the frames are nested. Percentages from 1 to 1,000 are possible; specifications are 50, 75, 100, 125, 150 and 200 percent. 100 percent does not change anything. Five fixed points hold one of the four corners or the center of the original selection. The preview shows new overall dimensions and the upper left position in board points; it does not change the board yet.

Distances, shapes, images and free hand scale proportionally. „Scaling font sizes is optional and rounds to whole values between 8 and 96. Contour thicknesses, text interior distances, frame titles and routing distances of rectangular connections retain their size. If the font or object dimensions are too small outside 1-10,000, the entire action is rejected. Frame contents must not fall into the fixed title area when being reduced. Scaling over the corner handles of an individual frame, on the other hand, still only changes the limitation thereof.

Internal connections remain at their target objects, free endpoints scale with them. If a selected connection leads to a non-selected destination, the dialog asks to select that destination or disconnect. Unselected connections follow their target objects as before. Move Only also blocks scaling; a locked element, including implicit frame content, prevents the entire action.

Changes to membership, geometry, connection points or lines received in the meantime prevent the adoption of an outdated design. Font sizes are additionally compared when they are scaled along. Other current content and colors are preserved. Esc or cancel discards the draft, adopting the view fits the result. An undo/redo covers the entire scale. Joint pulling on selector handles, twisting and non-proportional stretching of groups are not yet included.

## Position and size

Select a single object and open “Position and Size” in the selection bar. X/Y denotes the upper left corner; width and height are board points, regardless of the current zoom. Decimal values are possible. Coordinates are between −1,000,000 and 1,000,000, measures between 1 and 10,000. Only actually changed values are adopted; if the same values are altered in competition, the design remains open with a hint. Esc or abort change nothing. After acceptance, the object is fitted into the visible section.

“Keep aspect ratio” couples width and height to the original proportions. For images, this is always active. „Move only allows only X/Y in the dialog, completely locked objects do not allow any changes. For bound and free lines/arrows, the endpoint grips and the separate dialog “Edit endpoints” are available. Multiple selections and entire groups use the “Scale Selection” dialog described above.

In the case of a single workable object, four enlarged hitting areas are located at the corners. The opposite corner remains fixed when pulled. Switch keeps the aspect ratio, images scale basically proportionally. With active magnetic alignment, the moving edges latch on edges/centers of other objects; Alt temporarily suspends the latching. The capture area is six screen pixels at each zoom. A uniform aspect ratio is obtained in the case of proportional locking. Specific frame contents do not serve as a target for fishing. A coating over the opposite corner does not reflect the object, but limits it to the minimum size. When dragging, 60 × 40 apply to ordinary objects and 120 × 80 to frames; even smaller objects are not enlarged. Numerical input allows smaller dimensions up to 1 × 1.

The corner handles can be reached by tab. Arrow keys move the focused grip by one boarding point, switch+arrow key by ten; Alt+arrow key gets the aspect ratio. Keyboard changes do not snap in. Each key action is an undo step, a complete pulling movement as well. Undo of a left/upper handle restores position and size together. If an already received geometry, type or blocking change is detected during the pulling, the local size change will continue; already executed local changes will remain in the undo course.

Frame content is moved together when a numerical position change occurs, including nested content; completely blocked content blocks this movement. Purely changing width/height does not move the content. Corner handles basically only change the frame boundary, even if the upper left corner moves in the process. Font sizes and frame contents are not scaled.

## Format text

Select one or more notes, texts, rectangles, ellipses or rhombuses and open in the “Design text” selector bar. Font sizes from 8 to 96 board points, normal/fat, normal/italic, text color and the orientation left/centre/right and top/centre/bottom are selectable. The text color can be entered via color presets, color selectors or hex value. The preview shows the design based on the first element; it is not a true-to-scale copy of its shape. The text field on the board retains its size. Larger font can therefore appear cut off; then enlarge the object or reduce the font.

“Adopt” only changes properties that have been explicitly edited in the dialog. With a mixed selection, other sizes, colors and styles are retained. “Standard Design” resets all six properties to the previous standard. An acquisition counts as an undo step for the entire selection. Esc/Cancel discards the draft. Frame headings, image descriptions, lines and free hand are not formatted; with a mixed selection, only the supported text elements count.

Both blocking modes prevent text design, even “Move Only”. If an affected item has been blocked/removed during the open dialog or the same edited property has been changed elsewhere, “Apply” will end with a message. Close and reopen dialogue loads the current status. Foreign changes to text content, position and untouched style characteristics will be preserved. The underlying live matching remains object-based; changes that occur at the same time only after this check are still not a field-wise CRDT.

The design applies to the full text of an element and is taken into account in live views, presentations, clipboard, templates, stored board versions and SVG/PNG export. Individual words format differently, font families, lists and hyperlinks are not yet included. Existing boards without format specifications retain font size 18, normal dark green font and alignment at the top left.

## Change object types

Select one or more sticky notes, text boxes, rectangles, ellipses or rhombuses and open “Change object type” in the selector bar or quick actions. Select a target type and check before/after examples and the number of objects actually affected. A takeover is a maximum of 200 selected elements and counts as an undo step. If the selection includes frames, pictures, lines or free hand, the action is not available. Only selected objects are converted; groups and frame contents are not fanned out additionally.

Identifier, complete text, text design, position, size, level, grouping and stored web link are preserved. Connections retain their target identifiers and anchors. The available text area changes depending on the form; especially in a rhombus, less text may be visible. The content remains fully accessible in the text editor. The change of type does not automatically adjust font size or object dimensions.

Shapes retain contour width, line pattern and transparent filling when alternating between rectangle, ellipse and rhombus. Notes and text fields do not support these properties; a hint appears before they are removed. Colors are stored. Undo restores the lost properties, Repeat removes them again. Both blocking modes prevent conversions. An interim type change, a removal or a new contour/filling change that would be lost, cancels the entire takeover. Other received changes to text, position or design will be received. In the event of a conflict, close the dialogue and reopen it with the current state.

When a type change is reversed, the type and shape design are checked together. If these have been changed elsewhere in the meantime or the object has been blocked, the affected conversion remains and the history reports a conflict. Independent new texts or positions are retained at Undo. Live matching remains object-based, not field-wise CRDT.

## Create notes from text, spreadsheets or the clipboard

A filled import design is used when closing, at **Abortions** Or not immediately discarded Escape. **Further processing** receives text, color, division and table settings; only **Draft rejection** closes without insertion. Escape or the closing cross in the query also returns to the draft. Empty designs close directly.

If there is already text, ask a new CSV/TSV selection **Replace text with file?**. **Keep the previous text** does not change anything, **Loading file** Reads the new file and adjusts splitting and separator recognition. If the ending is invalid, too large a file or reading errors, the previous draft is retained. After reading, the focus is again in the text field. Prepared content and ongoing reading are protected during reloading via the browser warning, but not permanently stored.

“Notes from text” in the toolbar opens the import dialog, also on the mobile phone. Enter text directly or insert it from another application. ‘Everything in a note’ is given paragraphs; ‘One note per row’ skips blank lines and distributes the notes to 1 to 8 columns. ‘One note per table cell’ processes tabular cells, for example from a spreadsheet. Quote marks around cells allow line breaks, tabs and doubled quotation marks. Inside empty cells/lines are retained as gaps; empty outer edges are omitted. Colors are selectable before insertion, the preview is scrollable.

An import contains a maximum of 100 notes, a total of 50,000 characters and 5,000 characters per note. Tables shall not exceed 100 rows/columns. Entries that are too large or incorrect are completely rejected; nothing is silently cut off. Notes appear in the middle of the current section, above existing objects, with their own identifiers and without locks. After that, the entire import is selected and can be moved together, grouped or undone with an undo. Already existing groups and blocked objects remain unchanged. Long texts are limitedly visible in the notes and are fully accessible via “Edit text”.

Ctrl/Cmd+V outside of an input field inserts a single-line plain text directly as a note. Multi-line text, tabs or longer texts open the preview as a single note; the division is explicitly chosen. A single copied PNG, JPEG or WebP image uses the same checked image import as the file upload (maximum 5 MB, 20 megapixels, no animations). WiBo object copies remain as objects. In text fields, the browser still adds normal text. There is no automatic access to the system clipboard; the mobile button opens a field for manual insertion.

Using “Load CSV/TSV file” select a UTF-8 file with a maximum of 200 kB. Loading replaces the draft text and switches to “CSV/TSV: one note per cell”; the original file is not uploaded or saved as an attachment. In the event of read errors, the previous draft is retained. Alternatively, insert CSV text and choose this division yourself. Only “Insert notes” writes the displayed notes into the board.

Comma, semicolon and tab are supported. Automatic recognition prefers uniformly constructed data sets; in the case of a plurality of possible separators, it requires a selection. TSV files start with Tabulator. The character used is displayed and can be changed at any time. “Leave out first table line as header” skips the first record, even if it is empty. Multiline cells count as a data set. Quote marks within enclosed cells are doubled. Check the preview before insertion; changing column numbers are allowed. Please export files not saved as UTF-8 in the spreadsheet accordingly.

Table formatting, formulas, HTML and links are not executed or embedded, but treated as text. The import generates sticky notes, not a table object; XLSX files are not read in. Open import designs remain only in the dialogue and are discarded when closing or reloading.

## Manage guest links

Finding team owners **Expired tidying** Now also directly under **Invitation → Guest links**, as soon as visible hits contain expired links. Where appropriate: **Expired** or **All** Choose as a view. tick individual entries; or **Shown Expired Select** Use: Only visible expired hits are selected. **Show more guest links** expands the list without automatically selecting new entries. **Check Selection → Selected links revoked** Remove all checked entries together; active links remain protected. This action applies exclusively to the open board and does not require any instance administration.

During the selection, the reload pauses in the background. Change filter/sorting, change to team rights and manual update empty the selection. In the event of an interim change, the entire action shall be rejected; **Update the list and re-select** Load the current status. The revocation again creates space in the limit of 50 guest links per board. The administration can still track the individual revocations in the activity log.

Das **Pen symbol → renaming guest link** Changes only the name of a release. Enter 1-100 characters and select **Check for change → Save name**. The previous link, its rights and its expiration will remain; you do not have to redistribute it. Spaces at the beginning and end are removed. This also works for expired releases without re-activating them. In case of a conflict charges **Load current status** the new comparison value; your own name design is preserved and must be re-examined. If it already corresponds to the stored name, no further writing process is necessary.

“Invite” on the board opens guest releases for team owners. “New guest link” offers a name, “View only”, “View and comment” or “Edit” and validity. Specifications are 1 hour, 1 day, 7, 30, 90 and 365 days. **Own duration ...** opens a mandatory field for 1 to 3,650 whole days. The runtime starts with creation or replacement; one day is equivalent to 24 hours. A valid link is not linked to one person: several guests can use the same link at the same time and receive the selected access to this board, including files, without an account. Other teamboards, team templates and stored board versions are not released. Editing also allows file uploads and workshop control.

After creating, copy the link and forward it specifically. About the **Copying symbol** On the list entry you can also copy it again after closing or reloading. Rights and expiration remain unchanged. The link also appears in a markable field; if the browser refuses access to the clipboard, copy it manually. The re-mailing is also available here. Expired or revoked links are not output; in the case of an intermediate change, the list is first updated.

**Older links:** Before this update, only one non-reversible check value was stored. These links continue to work, but cannot be reconstructed. The list shall identify them accordingly. Once **Replacement** creates a link that can be copied again in the future and makes the previous link invalid; then pass on the new link.

Guests arrive directly on the board without a naming obligation and receive a random name such as **Guest Fuchs a3f2**. Das **Personal symbol** Opens at the top **Your guest name**Enter voluntary display names or leave blank to return to the original random name. The name appears in the list of participants, on the cursor and for new contributions; existing comments retain their previous author text. Display names are not verified and do not confer any additional rights.

The guest identity is stored in the same browser for up to 30 days. Upon re-visit, the name is retained; the guest link must still be valid. Other devices, private windows or deleted browser data result in a new guest identity. Multiple tabs of the same browser profile belong to the same person, but may appear as separate live connections. A shared browser profile does not distinguish different people.

The list shows the name, role, expiration time, active status and the time of attachment for new links. „Active links, „Expired links and „All links filter the display. Owners receive changes live; in addition, it is reloaded upon return and every 15 seconds. HTTP access ends with the stored expiration time regardless of the display. Existing guest connections are re-authorized and separated at the latest at the regular rights check.

“Replace” opens name, new role and new runtime. “Check change” shows the effects, “Replace link now” creates a new key: the previous link will be invalid immediately, its guest connections will be rechecked and disconnected if necessary. The new link must be redistributed. This also works for expired links. The previous release will not be tacitly extended or upgraded.

Das **Clock symbol → Change time** Only changes the sequence of a still active link. Choose the date and time in your local time zone or a default of 7, 30, 90 or 365 days from now. **Checking for change** shows the previous and new expiry dates, including extension or shortening; **Storage time** Takes over this very moment. The link does not have to be redistributed and retains its rights. The change affects everyone who knows this link. A maximum of 3,650 days from now; past dates and reactivation of already expired links are excluded. In the event of a conflict, you can directly engage in dialogue **Load current status** Choice. Your entered date will be preserved; the previous expiration will be updated. Subsequently, re-check the change and explicitly save it. Even older, non-recopiable links can change their running time in this way.

“Revocation” requires confirmation, removes this link and terminates its access. Content is preserved. Team memberships and other guest links continue to grant their own rights. Outdated replacement/withdrawal drafts do not overwrite recent changes; “Load current status” explicitly takes over the current entry. Maximum 50 links including expired entries per board; revoked links no longer needed to free up space. There are no personal invitations, one-time links, password protection or access statistics yet.

After an error in changing **Guest rights** or **Duration** stands **Load current status** Ready. Only the current link status is read. Your role selection or your date will be preserved and will not be automatically saved. If your design already corresponds to the stored value, the dialog shows this and prevents unnecessary storage. Expired or now revoked links cannot be activated again; if authorization is missing, the change remains blocked. This also applies to the corresponding dialogs in the admin area.

### Review guest links as an administrator

**Expired tidying** appears as soon as loaded hits contain expired releases. Select the entries individually or **Displayed expired selection (max. 50)**. The aggregate selection includes only already loaded hits and at most the first 50 expired links. Active links remain blocked. **Checking selection** shows all affected releases with team, board and expiration; first **Selected links revoked** Remove them definitively. This frees up seats in the 50-link limit of the boards. The previous and new revocation entries remain accessible within the 90-day retention in the activity log.

During the cleaning up, background updates pause. More pages can be reloaded; new entries are not automatically selected. **Repeal of selection** empty the selection, **Ending the cleanup** closes the mode. Manual updates and applied filter changes also empty the selection. If in the meantime only one selected release has been changed, replaced or removed, nothing will be revoked. Then reload the list and select again. If the server response is interrupted, check the remaining entries first, as the action may already be saved.

Click on one **Team or board name with filter icon** in a sharing card to see exactly these sharings. A board also chooses its team. The boundary appears above the hits: With the **x on board filter** return to all boards of this team; the **× on the team filter** Remove both boundaries. The same names of other teams/boards are not selected. Search, status, guest access and sorting can still be combined; counters, reloads and changes remain related to the selected limitation. Not yet applied search/filter designs are not applied by the quick action. **Reset** removes all filters and shows active links of all teams again.

**Name of name** opens the same renaming dialog also for foreign team releases and expired entries. **Course** The name is changed to old and new names. Keys and board contents are therefore not accessible.

**Profile menu → admin area → guest links** shows releases of all teams, even without membership in the respective team. combine search by link name, board, team, or creator with status and guest access; and **Applying filters** Choice. The counters distinguish active and expired links within the search and rights selection. **Show more guest links** loads the next 50 entries; **Updating** Load the current status. The list shows the time of this snapshot.

Each share shows team, board, access rights, expiration and investment time. For new links, the creator is also recorded; for older ones, there is a corresponding indication. **Revocation → Access revoked** also ends releases of other owners. If someone has replaced the link in the meantime, nothing will be revoked: first **Update the list and re-check it**, then select the current release again. This administration does not give you board processing rights or guest keys. For copying or replacing, the owner rights on the board still apply.

Revoked links disappear from the overview. Installation, replacement and revocation from this update are in **Activity log** for 90 days; previous actions are not recorded retroactively. Longer link validity does not extend the separate 30-day storage of the guest identity in the browser.

The button **Duration** also opens the same flow dialog for external active releases. It does not give access to board content or the link key. Runtime changes also appear in the activity log; expired entries have a locked runtime button.

## Team membership and ownership

Provide team roles and guest links **Views**, **Comments** und **Processing**. For team members, there are additional **Owners** with administrative rights. The role specification **Comments** Allows new discussions, answers and the processing of own contributions; board content, files and workshop control remain protected. Complete/reopen discussions is part of the workshop control, which is provided to the editors and owners as standard. Commenters can click on an object and click on it in the comment section **Selection** use them. Viewing and commenting include reading and downloading accessible board files; there are no own download/export bans.

Owners open on board **Invitation → Team Rights**. The list shows team specification and actually effective board rights. **Change boarding rights** Offer **Adopt team requirements**, **No access**, **Views**, **Comments** und **Processing**. After **Checking for change** the previous and new rights as well as the renewed connection check are displayed. First **Store board rights** accepts the change. search; and **Board exceptions only** make it easier to choose; owners cannot be restricted here.

With its own board role, **Adapting individual rights** activate. The four switches then replace the role specification for this person on this board:

- **Processing Board Contents:** Change objects, design and board metadata and create stored stands. The use as a source for copies and templates also requires this right; its team rights apply in addition to the creation in the team.
- **Commenting:** write new contributions and answers as well as edit your own contributions.
- **Manage files:** Upload, rename and delete. Inserting a new image or PDF also requires the right to edit board content. Existing images can be placed with content rights.
- **Steering workshops:** Control timers and votes, share your own board view and complete or reopen discussions. Editing the workshop agenda, on the other hand, is part of the content rights.

For example, someone can edit content without managing files, or moderate a workshop without being allowed to change objects. The list of members shows **Individual rights** and the permitted actions. A role change in the dialog resets the switches to the new role default; **Adopt team requirements** und **No access** remove individual switches. Reading and downloading remain part of a permitted board access. For guest links, the three roles without additional individual switches still apply.

A board exception replaces the team role for this board and can restrict or extend rights. It will also be retained in the event of subsequent team role changes; **Adopt team requirements** lift the exception. **No access** Removes the board from the overview of this account and also locks files, discussions, saved booths and new live connections. Old designs are not saved for parallel team/board rights changes; **Load current status** explicitly adopts the new requirement. Removing from the team also deletes the board exceptions so they don’t revive when added again.

Guest links remain independent, anonymous accesses. For registered team members, the team / board rights also apply if a guest link is also carried. However, anyone who logs out can use a guest link that is still valid anonymously; these links may be revoked for complete withdrawal. Already downloaded files or independent template/board copies cannot be retrieved by later rights changes. The creation of new teamboards and templates continues to depend on the team role; processing only by board exception therefore does not allow new teamboards by copying stands.

“Team Members” shows names, email, role, and deactivated accounts. Multiword search, team role and account status can be combined independently. The list is sorted by name, of course, and initially shows 20 hits; **Showing other members** expands them by 20 each. **Reset filters** restores the full selection. The list updates when returning to the tab, in the visible tab every 20 seconds and over **Updating**. Hidden tabs pause regular queries. Owners can add active, pre-created accounts as viewers or processors. Re-add does not change an existing role.

Change role opens the current membership. The new role is described with its rights; “check change” shows the transition, “confirm role” saves. Owners may appoint other active members as owners and then hand over their own role. At least one active owner must be preserved. A deactivated owner does not count as a replacement; account management also prevents the deactivation of a last active team owner. If multiple teams are affected, they all need another active owner.

After a role change, affected board tabs reconnect and load their current rights. The account remains logged in. Already obsolete role designs cannot be saved; “load current status” replaces the draft explicitly with the current membership. Removing and re-adding also invalidates an old draft.

Owners can remove memberships upon confirmation. Each member can withdraw via “Leave team” provided that the owner protection remains fulfilled. Account, boards, pictures and posts are not deleted. Separately received guest links remain valid and must be revoked on the respective board if necessary. After your own departure, the board overview of a still available team opens. There is no team deletion, team archiving, or removal of memberships other than re-add.

## Saved board versions

The gradient icon in the board header opens “Stored Stands”. Owners and processors can assign a name and save the current stored content. Complete ongoing text editing, uploads and storage requests first. New booths also appear on other connected team members; after reconnection, the list is reloaded.

In the preview of a stand, “Compare with current board” opens an overview of the added, removed, changed and unchanged elements. As a counterpart, the currently stored board on the server is loaded; open drafts and not yet saved local changes are not included. The specified times make the two versions visible. “Update comparison” loads both pages again, during which time the previous display is hidden. New changes made by other people do not automatically replace the comparison displayed.

The search finds old and new labels, object types and names of changed properties, regardless of capitalization and accents. “Type of change” filters the results; all actual changes appear first, a maximum of 20 per page. The total numbers are also preserved in a search. Open an entry to contrast text and changed values such as position, size, design, grouping, lock, link, image reference, or frame planning. Long values can be completely unfolded. Tab also reaches the foldable entries; Enter or Spacebar opens them. “Back to Stand Preview” returns you to the original preview and existing copy actions.

The comparison recognizes the same object by its identifier. A copy appears as a new object, even if it looks the same. Pure synchronization counters and equivalent default values do not count as changes. The stack and agenda order refers to objects that exist in both versions; newly inserted elements do not move their comparison places. It compares stored properties, no image pixels or connection paths automatically changed by displaced target objects. The comparison does not make any changes to the board and does not provide a selective reset.

An entry opens a preview with time, author's name, and object and image count. "Create as a new board" creates an independent copy in the same team and in the current project assignment of the source board. "Open copy" changes to that and adjusts the content to the screen. Open local edits and comment drafts must be completed before this change. The initial board is not reset.

Scene geometry, stack order, nested groups, both blocking modes, frame order, connections and placed images are preserved. Images are stored as their own copies in the stand and later in the restored board. Comments, votes, timers, guest links and ordinary file attachments are not part of the stand. Viewers are allowed to view stands, guests are not given access to the course.

Only team owners can finally delete a stand after express confirmation. Boards already created from this and the starting board are retained. Boundaries: 30 stands per board, up to 10,000 visible objects within 12 MB of scene data and 40 different images with a total of 50 MiB per stand. These are manual intermediates, no automatic change history and no instance backup.

## Profiles and accounts

“My account” opens its own profile and password area. The display name can be changed itself; the login e-mail manages the administration. Name changes remain stored in PostgreSQL and will also be displayed in connected boards at the next presence update. Previous comment texts and their stored author details are not retroactively changed.

When changing the password, enter the current password and enter the new password twice. The new password must be 12 to 128 characters long and different from the previous one. After a successful change, all account sessions, including the current ones, are terminated and then logged in with the new password. There is still no “forgot password” expiration, mailing or administrative password reset.

The “User Management” is visible to instance administrators. Multiple search words in name/email, account status and instance role can be combined. Sort by name or email; **Show more accounts** expands the list by 20 hits each. **Reset filters** restore the active account list. Role and deactivation are displayed separately.

**Processing** Opens name, email, instance role and account status. **Checking for changes** shows the actual values to be stored in comparison and explains the effects. First **Confirming changes** stores. Changes to email or instance role as well as deactivation will terminate existing sessions of the affected account. Administration grants account management rights, but does not automatically access third-party teams.

When closing an amended draft, you can continue to edit or expressly discard it. In the event of a competing account change, your draft will remain intact; **Load current status** Replace it only after confirmation. Administrative browser navigation protection takes open account designs into account. Designs remain in memory; they are not a permanent backup. The account page shows when the first call failed **Reloading an account** instead of an endless charge indicator.

Deactivate ends account sessions and prevents new account logins. It does not delete boards, files, comments or team memberships. After reactivation, a new registration is necessary; old sessions do not become valid again. Your own account cannot be deactivated here. The last active administrator cannot be downgraded or deactivated, even by competing changes. Accounts cannot be permanently deleted. Anonymous guest links remain independent accesses and must be revoked on the respective board if necessary.

In the case of simultaneous profile or account processing, an outdated memory status is rejected. The design remains visible. „Load current status expressly replaces it with the stored data. The account list updates via “Update” or reopen; no live administration feed.

## Organize boards

In the board overview, search words, project filters, “Favorites only” and sorting can be combined. The search takes into account board and project names, several words and spellings without accents. Sorting by last edit or title; “Without Project” finds boards not yet assigned. When opening a board and returning, the filters per team remain in the current tab. After a complete reload, the view starts again without a filter.

With “Remembers”, a board becomes a personal favorite. Favorites are only visible to your account and remain stored. Viewers can also manage their favorites. Managing Projects allows editors and owners to create projects and change names, descriptions and colors. The selection of a project in the list filters its boards; “New board” takes over the selected project. Boards created from templates can then be assigned.

With "Manage" on a board card, the title and project can be changed together. "Without a project" solves the assignment again. Content, guest links and rights are retained. Open boards show the new title live; the overview loads changes of other people via “Update”. In the event of a competing change, your draft will remain visible and will not be saved. „Load current status expressly replaces the draft with the stored information. Project and board dialogues support esc, tab limitation and return to the triggering element.

Projects are an order within a team, not additional permission limits. All team members continue to see all teamboards. A maximum of 100 projects per team; names must be unique within the team, regardless of upper case/lower case. No project nesting yet, archiving, deletion or moving to another team. The search does not search any content on the screen.

## Navigate large boards

The magnifying glass next to the zoom buttons or Ctrl/Cmd+F opens “Browse the board”. The shortcut applies on the screen, not during text editing, PDF import, presentation or episodes. Texts, frame labels, image descriptions and object types are sought in the currently open board. Multiple search words must fit together; capital/case lettering and accents are ignored. The list can be further narrowed down via "object type". Also completely blocked and only displaceable objects are found; removed objects are not.

Click a hit or press Enter in the search field to see it fit on the board. Shift+Enter jumps back. The sidebar closes, a violet border marks the target. The small hit bar offers Back, On and Return to Search. At the end, the episode begins again from the beginning. Starting does not select the object for editing and does not change content, locks or undo history. Esc on the screen or closing in the hit bar removes the marker. Search text and type filters are retained in the current board via panel change, not via reloading or a board change.

Follow live text changes. If the previous target no longer fits for the search or is removed, its marking disappears; the camera does not jump on unasked. The result list initially shows 80 hits; “Show more hits” loads more list entries. The hit sequence already takes into account all results.

The foldable overview map shows object areas and the current board section. One click centers the camera at the selected location and closes the search; the zoom is preserved. With keyboard focus on the card, arrow keys move the cutout by 100 screen pixels, with a changeover by 300. Pos1 or “Show the entire board” fits all objects. This navigation is also available with board-only readers.

No search via other boards, comments or file attachments and no text recognition in pictures/pdf pages. The map is a simplified area overview without readable text, real picture previews or accurate free hand / connection paths. The search only uses the already authorized scene in the browser. Large boards still require separate load and device tests.

## Start with a template

In the overview, select “templates” or “Start with template”. Retrospective, ideas workshop and project start are included. Select a card, check the preview, enter a board title and select “Create board from template”. The new board opens completely fitted. In the start templates, the headline and frame are blocked against accidental editing; notebooks remain freely editable. If necessary, frames can be unlocked via the object list.

“Save your own template” takes over the last saved status of a board of the same team. Enter the title and description, after which the template is available to all team members. Visible objects, nested groups, levels, both blocking modes, connections and frame order are preserved. Referenced images and imported PDF pages are stored independently. Subsequent changes to the source board do not change the template. Normal file attachments, PDF original files, comments, votes, timers and guest links are not adopted.

Each board created from it receives its own objects, groups and image files. Team members with reading rights are allowed to view templates and their previews; creating, using, archiving, and restoring require editor or owner rights. Guest links do not grant access to the team templates. An archived template can still be viewed, but only reused after recovery. Boards already created from this remain unchanged. The three supplied templates are always available.

The search takes title and description into account. Changes made by other people in the library are loaded with “Update”. Limits per own template: 1,000 visible objects, 20 different images, 2 MB object data and 25 MB image data. A maximum of 100 own templates per team including archive. Templates are not edited directly: create a board from a template, change it and save it as a new template. No template versioning yet, final deletion, transfer to existing boards or shared library across team boundaries.

## Collaborate in real time

The subscriber icon in the header area shows the associated names and roles. Your tab is marked “you”; other tabs of the same account appear separately. Unregistered guests will receive a temporary guest name. The number next to the memory status counts connections.

Other cursors appear with a colored name tag, selected objects with a dotted contour of the same color. A maximum of 20 selected objects per connection are displayed. The display is independent of your zoom and does not lock any objects. Cursor and selection are not saved, are not exported and do not belong to Undo/Redo. Upon leaving the area, the cursor disappears; upon presentation or switching to another tab, selection markings are also withdrawn. In case of network interruptions, the server automatically removes outdated information. Voluntary follow-up is described in the following section; forced follow-up is not included.

## Share a view and follow

Editors and owners can turn on in the Participant List “Share View”. The visible board section is divided, including zoom and movement, without menus or dialogues. In the frame presentation, the same switch is located above the slide; when actively released, the following will see each slide change live. A visible message with “Stop sharing” remains accessible on the board. Ending the presentation also ends its release.

In the case of a sharing person, “Follow” appears in the participant list. “Invite to follow” displays a message with “Follow view” and “Later” for other participants. Accession remains voluntary; no one is automatically switched. An invitation is valid for 30 seconds, resend is at the earliest after 15 seconds. It does not extend board permissions and does not create a guest link.

The following see their own, non-editable display mode. The split cutout or frame is proportionally fitted onto the screen. “End follow” or Esc returns your own board view and selection. Viewers can also follow, but do not share a view or send invitations themselves. Anyone who follows another person ends their own release so that no mutual follow-up loops arise. Open text inputs or imports must be completed before following.

When the release ends, the missing frame or the connection is broken off, an understandable indication with a quit button remains. Releases and invitations are not stored permanently; there is no central moderation role or forced retrieval yet. A split image can be transferred further in the background as long as the connection and its updates exist; “Stop sharing” explicitly ends this.

## Use the shared timer

Open the “Workshop Timer” via the clock icon in the header area. Editors and owners can choose a preset or their own duration between 10 seconds and 120 minutes and start the timer for the entire board. While it is running: pause or add a minute. A paused timer can be continued; reset provides the last time started again. Viewers see the remaining time without control buttons.

The advertisement also remains visible in presentations and following. At zero, "time expired" appears. The timer belongs to the board and continues to run even if all participants close the board or the app container restarts. Its operation is independent of Undo/Redo and does not change board objects.

If the connection is terminated, the last known display continues locally and is marked as offline. Taxation is only possible after reconnection. Simultaneous commands are checked on the basis of the last known status: In the event of a conflict, the current timer is loaded, then the desired action can be selected again. So far, there is no moderator role of its own; the editing rights of the board apply.

## Dot voting

“Vote” on the board opens the point vote. Enter a question, set points per person and maximum number per object. Adopt the current selection or all notes, alternatively select objects via the search and check boxes. A round includes 2 to 100 objects; a maximum of 20 points per person. The preparation is initially local in the sidebar and is only saved with “Start voting”.

During the round with plus and minus points or take back. Every successful click is saved instantly; there is no additional return button. The remaining budget is visible. Logged-in people share their points across all tabs and devices of the same account. Unregistered guests receive a browser identifier via cookie: several tabs of the same browser share the budget, another browser or deleted cookies generate a new identifier. This is intended for cooperative workshops and not a secured choice with personal verification. When switching between guest and registered account, the voting identity changes.

Owners and processors, including processor guests, are allowed to start, vote and finish rounds. Viewers see the current question and later the result, but are not allowed to vote or control. Individual voices of others are not transmitted; during the round, only the number of participants with at least one point is visible. After “End Vote ...” and confirmation, the results will be revealed for everyone. The ranking takes into account tie-ups and offers jumps to the objects. After completion, votes are no longer changeable.

New rounds take the previous result into a course with a maximum of ten earlier rounds. Object labels are frozen at launch; moving, renaming or removing the original object does not change the question and existing points. Removed objects remain as a named option, but can no longer be displayed on the board. Locked objects are also allowed as options; the vote does not change a scene and does not belong to Undo/Redo or Exports.

Rounds and voices survive reloads and container restarts. If there are connection problems, load the current status; there is no offline queue. Simultaneous changes of the same person in several tabs are checked against a ballot version. A maximum of 500 participant identifiers per round; no proof of load for this limit. No separate moderator role yet, automatic completion by the workshop timer, result file or processing of an ongoing question.

## Comments and discussions

The speech bubble next to the frame overview opens the comments. Select a single object and select “Comment” to create a discussion on it. Alternatively, select “Zum Board” in the comment bar. Owners, editors and commenters including appropriately released guests can write, viewers read along with. Comments are plain text; HTML and Markdown are not executed or formatted.

Blue markings show open object discussions, several discussions on the same object are counted in one marking. The marker follows movement and size change; click or enter opens a discussion. “Show object” leads to the corresponding location. If the object is deleted, the discussion remains readable and its marking remains in the originally stored location. Comments do not change drawing objects and do not circumvent their editing protection even for blocked objects.

“Specify as done” hides the mark and moves the discussion to the “Done” filter. “Reopen” is available there. If answered in the meantime, the completion requires first a look at the updated status. Answers to completed discussions are only possible after reopening.

Designs are preserved in the current tab when changing the sidebar. Further designs are displayed with jump buttons; discarding is expressly possible. Upon leaving the board or reloading, unsent texts will be pointed out. There is no permanent offline storage yet: send before reloading or otherwise backup. When there are connection problems, texts are preserved and can be resent; successful repetitions of the same attempt do not generate a double contribution.

Limits of this preview: 200 discussions per board, 100 posts per discussion, 2,000 characters per post, and 2 MB of comment data per board. No mentions yet, email notifications, subsequent text editing or deletion of posts. Comments are neither duplicated with objects nor displayed in image/SVG export or presentation slides; they do not belong to Undo/Redo.

## Selection and navigation

Draw a frame on an empty surface on the desktop with the selection tool. Shift adds objects to the selection or removes them. On touch devices, “multiple selection” turns on the tapping of multiple objects or the selection frame. Without this mode, a touch gesture on an empty surface shifts the view. H activates the hand tool, V activates the selection, N activates a notepad. Two fingers zoom in.

Ctrl/Cmd+A selects all non-deleted objects of the board. Arrow keys move the selection by one boarding point, shift+arrow by ten. Delete/Backspace, duplicate Ctrl/Cmd+D. In text fields, the usual text inputs remain.

## Layers and groups

“Arrange ...” in the selection bar or layer list provides “One layer forward,” “One layer backward,” “All forward,” and “All backward.” A single step moves a contiguous selected block over exactly one non-selected neighboring element. In the case of several separate blocks, this is done per block. The sequence of the selected elements among each other is maintained; blocks already lying at the edge remain there. All the way forward/rear places the entire selection together at the respective edge.

The explicit selection applies: groups selected on the board comprise their members; a group component selected individually via the layer list can be arranged separately within the stack. Group membership and geometry remain unchanged. A frame does not carry any contents with it in the case of a pure change in level; the film sequence is independent thereof. Filtered-out selected elements are also arranged – the level list specifies their number. Viewers do not see an arranging menu; both lock modes disable it for an affected selection.

An undo/redo takes the arrangement back together or restores it. Without an actual change in order, no undo step is created. Unselected free objects can technically get a new level value, their relative order remains the same. Locked objects retain their values. If older boards between locked elements do not allow a matching integer level value, nothing will be changed and a message will prompt the explicit unlocking of the adjacent elements. New ordinary objects appear in front, frames behind the existing elements. The layer list shows the top objects first. They are currently object levels, not named separate drawing surfaces.

Select multiple objects and click “Group”. Clicking on a group member on the area selects the entire outer group. If groups are grouped together with other objects again, the inner groups remain. „Dissolve group removes one grouping level; a maximum of 16 levels are possible. The list shows the group membership and allows the targeted selection of individual components.

Groups are logical summaries with common movements. Clipping, automatic layouts and relative parent-child coordinates are not yet included.

## Frames and regions

With "frame (F)" draw up an area or create a suitable large frame via "frame for selection". New frames are initially behind the existing objects. Select and drag on the title or border; on the inside surface, the objects remain directly accessible. “Name frame” changes the title. The frame overview at the top right jumps to the respective area, also for viewers.

The assignment is spatial: at the beginning of a movement, objects lying completely within the frame below its title line count as the content. They are moved together, including contained smaller frames. Groups that extend beyond a frame limit are not partly taken along. Anyone who pulls out an object removes it from the content. There is no stored parent-child assignment and no inherited editing rights.

When enlarging a frame, the position and size of the contents remain unchanged. When duplicated, the contained objects and internal connections are copied; when deleted, only the selected frame is retained. Multiple selection and “Select everything” can explicitly also select the content for deletion. Motion and copy are each an undo step.

A completely blocked content prevents the joint movement. “Move only” allows the joint movement, but prevents the copying of the protected content. The frame’s lock itself locks its geometry; the objects contained retain their own locks. Tied connections continue to follow their target objects; frames themselves do not serve as connection targets for the time being.

## Present frames

Select “Presentation frame” at the top or “Start presentation” in the frame overview. A selected frame becomes the starting slide, otherwise the presentation begins with the first frame. Without a frame, the frame overview opens with a note for creating.

The arrows next to each entry in the frame overview change the presentation order. It is stored and transmitted live, regardless of position and level order. Undo/Redo takes back a re-sorting as a joint step. Existing frames begin in creation order; new and copied frames are added. Multiple copied frames retain their relative presentation order. Both locking modes also protect the sequence: Affected frames must be unlocked first. In the case of old boards, the first sorting can affect other frames because their order is stored expressly for the first time. Viewers see the saved order, but cannot change it. An ongoing presentation will remain within its current frame if someone changes the order.

Navigate forward/back, arrow keys, image up/down or frame selection. Pos1/End jump to start/end. Clear horizontal swiping gestures are provided on touch devices. The display adapts to the screen and cuts contents to the frame boundaries. Blocked content is also shown. Optionally, full screen can be activated if the browser supports this. Esc or “Close Presentation” returns to the board; the browser can first use Esc in the full screen to leave the full screen.

### Presentation templates and ordering

In the template library there is the area **Presentation**: “Presentation by topic” (title and agenda, three topics with one section slide and three content slides each, conclusion) and “Short presentation” (five slides), each with placeholders and speech notes or as “frame only”. All slides are 16:9 and not locked. Each line is a theme; presented line by line, from left to right.

**Insert film afterwards:** Select a frame and select “Insert slide after” in the selection bar (or in the quick actions). To the right of it, an equally large frame is created, the remaining slides of the line move to the right with their contents, and the new slide follows directly in the order. Locked frames or contents to the right prevent this with a hint.

**Sort by arrangement:** In the frame overview (or in the quick actions), this button sets the presentation order to the reading direction of the board: lines from top to bottom, each line from left to right. Frames whose center is at the height of a line belong to this line; detail frames within a slide follow directly after it. The indication below shows whether the order corresponds to the arrangement. Undo with Ctrl+Z. The sequence is deliberately not automatically changed every time you move.

### Slide transitions

At the top of the presentation, “transition” specifies how to switch between frames:

- **Gliding** (Standard): The camera moves over the board to the next frame. Neighboring frames slide directly into the picture; with far-flung frames, the camera zooms out and back in for a short time. Depending on the distance, the journey takes about 0.5 to 1.3 seconds. On the way, contents between the frames are also visible; after arrival, the frame boundaries are tailored as before.
- **Overlapping**: The previous frame fades out in about 0.3 seconds.
- **Jumping**: Change without animation as before.

The choice applies to this device and this browser and remains stored. If “Reduce movement” is set in the operating system, it is overlaid instead of “Slide”. Another keystroke during a trip starts the next trip from the current camera position. Audio and video players appear after the transition. Participants who follow a divided view continue to see direct change.

### Stage view

The slide fills the entire screen, without the title bar and frame line of the frame. Head and foot bars fade out after about 2.5 seconds without mouse movement and reappear when mouse movement, typing or tab; the cursor also disappears. Arrow keys, space keys and presenter remotes continue to work. The diamond icon switches slide number and progress bars on or off the screen (stored per browser). Kanban and timeline frames retain their structure.

### Presentation shortcuts

| Button | Effects |
| --- | --- |
| Arrows, image up/down, spacebar | Back and forth |
| Pos1 / End | First/last slide |
| Number, then enter | Jump to this slide |
| B or point / W or comma | Canvas black / white; the same button or arrow button shows the slide again |
| L holding the pressure | Laser pointer (alternatively the pointer symbol for switching on and off, also for touch) |
| Mouse wheel, trackpad zoom, + / − | Zooming into the board freely; moving drag |
| 0, Esc or double click | From the free view back to the slide |
| F | Full picture |
| Esc | Step by step: free view, black, finish laser, then finish presentation |

Laser dot, black screen and free view also see the screen window and all who follow a shared presentation.

### Audience window and presenter view

The beamer icon opens a second window only with the slide. Drag it to the beamer or second screen and double-click or “screen full screen” to full screen. For teams/zoom, it is suitable for sharing a single window. The main window becomes the presenter view with current and next slide, time, duration since the beginning, timer and notes. The notes are the frame’s instructions from the frame overview. Buttons work in both windows. If the browser blocks the window, allow pop-ups for WiBo. Audio and video only run in the screen window.

### Invite viewers with a QR code

The QR icon turns on “Share View” and shows a QR code with link. Team members log in and follow automatically. Team owners can also create a guest link “watch only” for 24 hours; it appears in the guest shares and can be revoked there. “Show big on the screen” shows the QR code in the corner of the slide. Those who come via the link follow the presentation as soon as it is shared and see it borderlessly with the same transitions; controls also hide there.

The presentation does not change any board objects and preserves prior selection, view and open sidebar. Meanwhile, the machining surface cannot be operated. Live changes of other people remain visible. If a frame is removed, the next remaining position is displayed; without a frame, the exit button remains accessible. The presentation starts locally and is also available to viewers. They can also release processors and owners via "Share View" for the following participants who voluntarily.

## Lock objects

The entire selection is blocked via “Lock ...”. Alternatively, set individual objects in "Levels and Objects":

| Mode mode                | Behaviour                                                                                                  |
| -------------------- | ---------------------------------------------------------------------------------------------------------- |
| Freely process      | All available editor actions                                                                            |
| Moving only      | Change position; text, color, size, order, grouping, duplication and deletion remain locked |
| Completely blocked | No change and no direct selection on the surface; accessible via the layer list                |

A group with completely locked components cannot be moved as a whole. Editors and owners can explicitly change locks via the layer list. The locks protect against unintentional editing, but are not additional user permissions. Viewers cannot edit or unlock. The server rejects changes that violate the stored lock. While a blocking change is stored, further processing steps are shortly reset.

## Align and distribute objects

Select multiple independent objects or groups and align them left-aligned, top-facing or centered via the selection bar. Groups retain their internal arrangement; even frames with content count as a unit. Explicitly additionally selected frame contents are not moved twice. Frames with common content are grouped together so that no component is given contradictory positions. Tied lines follow their target objects and do not count as their own unit.

‘Equal horizontal distances’ or ‘Equal vertical distances’ shall be divided into at least three units. The distances between the edges become the same, even with different sizes. The outermost units remain standing, the other coordinate remains unchanged. If there is too little space, a hint appears; pull the external objects further apart. No automatic overlap is created. “Move only” remains possible; completely locked components prevent the entire action. Each alignment or distribution is a common undo step.

## Snap to guides

When moving, the selection of left/right edges, upper/lower edges and midpoints of other objects latches in. Violet auxiliary lines show the alignment. The capture area is six screen pixels at each zoom. References with a distance of more than 240 screen pixels transverse to the auxiliary line are omitted. Lines and free hand strokes do not serve as fishing targets; completely blocked forms can still be used as a reference.

“Align Magnetically” in the upper toolbar turns off or on the help for the current board session. Move freely with the old button pressed. Groups, multiple selections and frames together with their contents are shifted together; they do not rest on their own components. Blocking rules remain effective. The entire movement counts as an undo step. Keyboard movement remains pixel accurate. Change in size uses the corner aids described above; new shapes and frames lock in as described under ‘drawing and joining’. Equal distances can be established via the selector bar; they are not yet automatically recognized when pulled.

## Draw and connect

Select rectangle, ellipse, rhombus or frame and grow on the surface, also to the left or top. One click or one movement up to eight screen pixels generates the standard size. In the case of a major drawing movement, a minimum of 20 × 20 applies to shapes and 120 × 80 applies to frames. Preview and finished object use the same calculation; dimensions are limited to a maximum of 10,000 per axis. New frames lie behind existing objects, other new drawings on top of them.

With active "magnetic alignment", the beginning and moving corners latch on edges or midpoints of existing objects. The capture area is six screen pixels for each zoom. Even blocked objects can be references and remain unchanged. Old suppresses start and end point latches. Received changes to reference objects are taken into account during drawing.

Switching produces square rectangles/scarves/frames and circular ellipses. Alternatively, “1:1” in the upper toolbar turns on this limitation; the switch remains set for other drawing tools of the same board session. For lines, its inscription changes to “45°”. Alt only switches off the latching and does not cancel the restriction of proportion. Changes to Switch/Alt update the current draft even without further mouse movement.

Drawing designs are stored only when letting go. Esc, pointer abort, a second touch to zoom or loss of window focus discards them. Every finished item is an undo step. Invalid positions, measurements or a full board are intercepted with a note before taking over. During a draft, other board keyboard shortcuts are suppressed. On narrow displays, the upper toolbar remains separated from comments/frame overview and can be scrolled horizontally in the event of a lack of space.

Freehand (key P) draws a stroke with mouse, finger or pen. The contour color is freely selectable. A stroke covers a maximum of 2,048 support points; pressure sensitivity, smoothing and erasers are not yet included.

Select arrow or line and drag from start to finish. In the case of active magnetic alignment, an end point latches on or near an object at its next side center. The connection follows the location and size of this target object, even via live updates. Aligning old or off "magnetically" produces free endpoints. Switching or “45°” restricts the angle to steps of 45 degrees and also creates free end points so that anchors do not change the selected angle. Motion up to three screen pixels uses a standard connection; their anchor/angle rules remain the same. Connected lines are moved through their target objects; “releasing connection” converts the current visible geometry into a free line.

If a destination is deleted, the connection remains at its last position. When duplicating an entire diagram, the copied lines point to the copied objects. If only one line is copied, external connections are released and the visible position is assumed in an offset manner. Locks protect the line from direct processing; bound endpoints continue to follow their target objects.

Select a single line or arrow and switch between straight and right-angled when "line guidance". Right-angled connections are routed around the two bound target objects. Other objects are not yet considered as obstacles; for overlapping targets, the route can run through a destination.

The two round grip points move start and end independently of each other. Draw on another shape to reconnect; pull on free surface to solve this end point. Old suppresses the latching. The other end point retains its anchor. The preview is saved only when letting go and counts as an undo step. Esc, pointer abort or a second touch discard this preview. Touch points can be focused via tab and moved freely with arrow keys (switching: ten points); this releases the anchor in question.

Both locking modes prevent changes to the lines and endpoints. Fully locked lines remain accessible via the layer list. Groups remain logical summaries and not geometric containers.

## Copy, cut and paste

Ctrl/Cmd+C copies the selection as WiBo data into the system clipboard, Ctrl/Cmd+X cuts it out, Ctrl/Cmd+V inserts it in the center of the visible board. In text fields, these keys retain their normal meaning. Entire groups and frame contents are taken along; internal connections point to the new objects, external anchors are released. Each insert receives its own object and group IDs. Copying or cutting out locked components is not possible, as is the case with duplication.

The “Copy Selection”, “Cut Selection” and “Insert WiBo Selection” buttons use their own clipboard in the current WiBo browser tab. It also works without the release of the system clipboard and is maintained when changing over the board overview. Reloading or closing the tab discards this internal clipboard. For other tabs or programs, use the keyboard shortcuts of the system clipboard. The clipboard contains WiBo data, no image export or portable board archive; ordinary text and external raster images are inserted via the text/image import described above.

Limits: maximum 500 objects, 20 different image files and 2 MB object data per selection. Images and gridded PDF pages are referenced within the same board and taken over as their own image files when they are pasted into another board of the same instance. For this, the current session still needs reading rights to the source board and writing rights in the destination. Original PDFs and other attachments are not copied. No access data is written into the clipboard. In the case of a cancelled image transfer, files already taken over remain under “Files”, no partial selection is placed on the board.

When inserted into another board, it shows **Picture 1 of ... is copied ...** the progress on the different image files. Multiple objects with the same source only need a new file. For each image, 20 seconds are for source retrieval and 60 seconds for reading, uploading and confirmation. The target board requires editing and file rights; existing files are still used within the same board. During the transmission, WiBo prevents a second start and the change to the overview.

Only after all confirmed transfers is the complete selection inserted. If a transfer or final placement fails, no partial selection is made. Already saved images remain under **Files** attainable. If confirmed unclear, check it before you re-paste the entire selection so that no unnecessary upload copies arise. There is no automatic continuation of an interrupted copy operation.

Cutting and pasting are each a separate undo step. Insert neither the source nor the clipboard deletes. Undo removes the inserted objects, not the stored image files.

## Text and undo history

Double click or “Edit text” opens the text editing directly on the object (on small displays below). Ctrl/Cmd+Enter takes over, Esc discards the draft text.

Ctrl/Cmd+Z undoes the last editor action. Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y repeats it. Creating, erasing, duplicating, groups, alignment, levels and locks are also recorded; a pulling movement counts as one step. A maximum of 100 steps per open session. Reloading deletes this local history. Files, accounts, and team management are not part of editor history.

Independent interim changes of other persons will be retained at Undo. Already from other changed fields or now blocked objects are omitted and reported. The underlying synchronization is still object-based, not a field-wise CRDT.

## Images on a board

“Insert image” in the toolbar opens the file selection. On the desktop, individual or several images can also be dragged onto the drawing surface; individual images appear directly at the storage position, several images after examination and arrangement. PNG, JPEG and WebP are supported up to 5 MB and 20 megapixels per image, without animation. The board copy is aligned, limited to a maximum of 4,096 pixels per page and stored as a WebP with quality 90. Transparency is maintained; metadata is removed. The original remains on your device.

Image objects can be moved, scaled proportionally, grouped, framed, duplicated and locked. „Image description changes the accessible name. Under “Files” the same board copy can be placed or downloaded again. Normal file attachments are still stored unchanged; they do not automatically become image objects.

Undo removes the placement, not the saved file. Image files with references from the scene – including deletion markers for recovery – are protected from final file deletion. A cleanup of image history that is no longer required follows with the version/memory management. JSON-Export contains references, not embedded image data; an independent board archive is still open.

## PDF pages

“Insert PDF” opens the file selection. Alternatively, drag a PDF onto the area or click on “Pages” under “Files” for an existing PDF. The preview shows one page each; browse with “Back” and “Next”. Under “Select Pages” enter individual pages or areas, for example `1-3, 5`. Duplicate information is summarised and the pages are inserted in document order.

Limits of this version: PDF up to 5 MB and 200 pages, maximum ten pages per import, no password-protected documents. The original file will be retained as a download. Each selected page is gridded locally in the browser (maximum 2.048 pixel edge length, maximum double PDF point resolution), then stored as a checked WebP image file and placed as a separate image object. Original text, links, forms and PDF layers are not interactive on the board. Complex special PDF formats can be rejected; check the preview before inserting them.

The sides appear in a grid with up to three columns. The entire placement counts as an undo step, after which the pages can be edited individually. Re-import from file management uses the existing original file. In the event of cancellation or errors, files already uploaded remain in the file management; they are not quietly deleted. Repeat within the same dialog uses already prepared pages again.

## Crop images

Select a single image and open the blank icon in the selection bar. Four corner handles change the neckline, dragging on the surface in between moves it in the original image. The opposite corner remains fixed when scaling; handles do not fold over it and do not leave the image. Minimum size is one percent of the original width and height. On a focused handle or the cutout surface, the arrow keys function, with switching in larger steps. An ongoing pulling movement can be aborted with Escape; even pointer abort, loss of focus, hidden tab or size change of the preview discard this gesture.

"Aspect Ratio" offers Free, as the original, square (1:1), 4:3, 3:2, 16:9 and 9:16. The specification is adjusted centrally within the current section and is retained during dragging or during keyboard changes. This means the visible aspect ratio, not the ratio of the percentage values. For a larger new cutout, first select “Whole Picture”. The format default applies in the open dialog; the stored image still contains only the actual section.

"Adjusting edges more accurately" opens the previous percentage fields and controls for left, right, top and bottom. Their processing changes to the free aspect ratio. The preview darkens hidden areas. “Take over blank” changes the image position and dimensions so that the remaining section remains at the same point on the board. “Whole picture” resets the design and the format default; only take over saves it. Cancel and escape outside of an ongoing gesture discard the entire draft.

The original file is not changed, even with inserted PDF pages. Hidden areas remain in the original file, in board copies and in the SVG export; tailoring is not a blackening of confidential content. PNG and PDF show the visible section. Presentations, saved stands, previews, duplicates and templates take over the section. A joint Undo step can take it back. The board level comparison names changes as “picture section”.

Both types of blocking prevent the blank. If the image file, size or section has been changed during an open dialog, the transfer is rejected. Independent changes to the description or position are maintained. Severely reduced sections or the resetting of an image that has now been greatly enlarged can exceed the permitted object dimensions; then scale the image beforehand. No rotation yet, perspective correction or permanently stored format specification.

## Export a board or selection

“Export texts and CSV” opens the content output. Select the entire board or “Selection when capturing”; groups and frame contents are added as in image export. “Adhesive notes only” restricts the output to notes. Empty objects are initially omitted; frames with instructions count even without title as filled. With “Include objects without text” empty cards can be output. Up to 2,000 objects in the selected area before these filters are applied.

The order follows either the visible position (first up to down, with the same height left to right) or the planes from the rear to the front. CSV contains one line per object with full text, frame instructions, type, color, lock and object identifier, and board title, capture time and scope. UTF-8 with BOM and semicolon; formula-like values receive a leading apostrophe. The text file contains numbered sections with full text and frame instructions. Images, file contents, stored web link fields and discussions are not included; addresses entered into object text remain clear text.

The preview captures the locally available status, including as yet unconfirmed own changes. Live changes, new selections or a new board title do not automatically change this status. „Accept current board state expressly renews it; filter and export format remain selected. Offline, only already loaded content is available. The file preview shows a maximum of 12,000 characters, the download the full scope. The export does not change the board and does not grant any new rights. „Back to image export leads back to PNG/SVG and JSON.

Via “Export board” at the top right, download the entire board or the current selection as PNG, SVG or PDF. Groups and frame contents are fully considered; blocked objects remain visible and are exportable. Zoom, control bars, selection markings, grids and guide lines do not appear in the file. Connections use their currently visible geometry, even if their target objects are not part of the selection.

PNG offers single or double resolution, limited to 4,096 pixels per edge and 16 megapixels. White or transparent background is possible. SVG contains vector forms, text and embedded raster images, without access tokens, external image references or HTML. PDF pages remain raster images. The preview shows the last produced export. Fonts are not embedded, changes can vary slightly depending on the system; notebook shadows are not included in the export.

"PDF · Document" offers A4 and A3 as well as portrait, landscape or an automatically matching orientation to the aspect ratio of the content. Under “Pages → One page” the full content is set proportionally and centered on a white page with at least 10 mm border. The graphics resolution corresponds to the PNG output (1x or 2x, maximum 4.096 pixels per edge and 16 megapixels). Small selections can seem fuzzy when enlarging on paper; very large boards become correspondingly small. The preview shows the included board graphics, not the paper page with its edges. Texts and forms are embedded in the PDF as an image, therefore they cannot be searched or copied as text. The creation takes place locally in the browser.

“Pages → One page per frame” creates a multi-page document in the order of the frame overview. “Entire board” takes over all visible frames including nested frames as its own pages. “Current selection” takes over only expressly selected frames; contained subframes appear in the page contents, but do not receive an additional page without their own selection. The numbered list shows the planned pages. A frame can be selected via its title on the board. If the frame is empty, the download is blocked.

Each side of the frame shows exactly the spatial frame section including titles and overlapping objects. Overlying content is cut off; group members outside are not supplemented. Superordinate or only overlapping other frames are hidden as in the presentation. The automatic alignment is per page, so mixed up/cross format pages are possible. The preview shows the first page. A maximum of 30 pages, 2,000 visible objects per page, a total of 64 megapixels and 64 MB of PNG graphics data as well as 20 MB of different source images. Fewer frames or simple resolution help to reach the limits. Pages are created one after the other, the progress is visible. Error or abort prevent the entire download; no incomplete PDF. No searchable vector text output or own page sorting in the export dialog.

Limits: 2,000 objects per export, together maximum 20 MB of different image files and 40 MB of rendered object content. If images are missing, the export is canceled instead of creating incomplete files unnoticed. An export reads the state at start and does not change the board. Close or “Cancel export” interrupts pending work. A complete re-importable board archive is still open. „Board data as JSON remains available, but only contains image references.

## Format text ranges and rotate objects

Double-click on text, notes or a basic form opens the text editor. Mark a part of the text and choose bold, italic, underline, or a color. Without marking, the buttons apply to the entire text. Enumeration and numbering place visible characters before the selected lines; nested lists and inline links are not yet included. Ctrl+B/I/U formatted, Ctrl+Z/Y undoes or repeats inputs. Ctrl+Enter takes over, Escape discards. Inserted text does not take over foreign HTML. The text area shows the note color or a white background regardless of the app color mode.

Choose a free object and pull the round rotary grip. Switchover stops in 15° steps. When the rotary grip is focused, left/right change the angle by 1°, with changeover by 15°; Pos1 resets it. An exact degree value and ±90° are below **Position and size** attainable. Both types of locking prevent rotation. Change in size and image section take into account the angle; rotated change in size initially does not latch on auxiliary lines.

Rotatable are text, notes, basic shapes, pictures and free hand strokes. Frames, tables, media, mind maps and groups as a common unit follow later. Formatting and angles are retained during copying, saving, in templates and exports. The common overall design of an object remains **Designing the text** available.

## Mentions, discussions and notifications

Type in the comment or reply **@** or selective **Mention of the person**. Search and select the desired account. Only the selected persons will receive a notice; a name advertised alone will not trigger a shipment. In the selection menu you can remove recipients again. Up to 20 accounts with board access are possible. Guests can respond, but don’t have an account search or personal inbox. Even when editing your own contribution, mentions can be added and removed. New recipients will be notified; existing ones will not receive a second notice for the same contribution.

Mit **Discussion followed** You will receive hints of new answers. Own new contributions activate the subscription automatically. **No more follow** It also remains in the case of further own answers. If necessary, activate discussions before the update manually. People with reading rights can also follow.

Die **Bell** In the workspace and at the top of the board, your last 100 hints from 90 days will open. The item shows unread clues in this list. **Opening up the debate** Leads directly to the appropriate board and conversation. read/unread and **Read all the signs.** Only change your own overview. In the case of revoked board rights, notes are no longer delivered. The list updates every 30 seconds in visible tabs; **Updating** Read new immediately.

Underneath **Settlements** In the bell, you determine which new clues you want. Email is initially turned off and requires set up SMTP. Mails contain a general note and the link, not a comment text. Before each delivery attempt, access, account status, address, settings, reading status, and current mention or Subscription checked. Invalid mails are discarded; valid ones are tried for a maximum of 24 hours. Already sent mails cannot be taken back. If the mail queue is full, the comment and personal note remain.
