'use strict';
/* 0.20: wishlist tools, area "workflow": recipes (a style to repeat on another video). Dry run (preview) and the
   visual check after edits are added to every edit tool in tools.cjs and runtime-v13.js. */
module.exports = ({ tool, id }) => {
  const name = { type: 'string', minLength: 1, maxLength: 60, description: 'The recipe name, for example "Badminton hype".' };
  return {
    group: ['workflow', 'Recipes'],
    tools: [
      tool('save_recipe', 'edit', 'Save a recipe', 'Saves the style of a project as a recipe to repeat on later videos: frame shape, colour (look and adjustments), text styles by role (headline, tag, caption) with fonts, sizes, colours and animation, transitions, sound mix and music choice, effects used and pacing (shot lengths per part of the video). Recipes are kept on this computer and shown in the editing memory. The same name replaces the older one.', { project_id: id, name, note: { type: 'string', maxLength: 300, description: 'When to use it, in one sentence.' } }, ['project_id', 'name']),
      tool('list_recipes', 'read', 'List recipes', 'The recipes: those that come with the app (Documentary, Travel vlog, SaaS explainer, Podcast: pacing, text, graphics, music and a guide of how such a video is built) and the saved ones. Pass name for one in full. Read the fitting one before planning a new video.', { name: { type: 'string', maxLength: 60 } }),
      tool('apply_recipe', 'edit', 'Apply a recipe', 'Applies a recipe to a project in one step: frame shape, colour on every clip, the look of animated graphics (also for ones added later), restyles the existing text layers by role (largest is the headline), transitions between clips and the sound mix. It does not add music, text or cuts: the answer gives the pacing and the music of the recipe as targets to follow. Choose parts with only.', { project_id: id, name, only: { type: 'array', maxItems: 7, items: { type: 'string', enum: ['canvas', 'colour', 'text', 'graphics', 'transitions', 'mix', 'effects'] }, description: 'Default: all of them.' } }, ['project_id', 'name'])
    ]
  };
};
