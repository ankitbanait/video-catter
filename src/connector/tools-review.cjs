'use strict';
/* 0.21: area "review" (Review with AI). wait_for_feedback lets the assistant that made the video stay ready: the person
   presses Re-edit in Video Catter and the comments arrive in the same chat. */
module.exports = ({ tool, id }) => ({
  tools: [
    tool('wait_for_feedback', 'read', 'Wait for the review', 'Waits until the person presses Re-edit in Video Catter, then returns their comments like get_feedback. Call it after telling them a video is ready to review. One call waits up to 45 seconds; when the answer has waiting true, call it again, and stop after about ten minutes.', { project_id: id }, ['project_id'])
  ],
  extend(find) {
    const g = find('get_feedback');
    if (g) g.description = 'Lists the comments the person left in the Review window of a project: the time (seconds on the edited timeline, with an end when it is about a range), the text, what was on screen, and for a drawing its place in percent of the frame and the texts it marks (marks: element ids). A picture shows the marked frames with the drawings. on_screen gives each text in full (its small line / main text / second line), when it starts and ends, its box, and the x and y that update_elements takes. An arrow drawn from a text points to where its x and y should go; check the result against the picture. An end on a comment says where the person saw it: the change is about the whole text or clip unless the words say otherwise. Apply each to the same project, one comment at a time, and answer it with reply_to_feedback before starting the next: the person can then keep or undo each change on its own.';
    const r = find('reply_to_feedback');
    if (r) r.description = 'Answers one comment with a plain sentence about what you changed (or why not). Call it right after the changes for that comment: everything changed since the previous answer is kept as this comment\'s change, which the person can undo. done false keeps it open.';
  }
});
