import type { Messages } from './vi';

export const en: Messages = {
  app: {
    module: { plan: 'Plan', finance: 'Finance' },
    waiting: 'Manager is open in another tab',
    loading: 'Loading…',
    lang: { switch: 'Tiếng Việt' },
  },
  plan: {
    nav: { today: 'Today', settings: 'Settings' },
    today: {
      cycleWeek: '{name} · Week {week}',
      scoreLabel: 'Day score',
      score: '{name}: {done}/{planned} · {percent}%',
      scoreNone: '{name}: —',
      noCycle:
        'There is no running cycle yet. Cycles come from the Sheet or from sample data (load it in Settings).',
      noTasks: 'No tasks today.',
      planToday: 'Plan today',
      planTomorrow: 'Plan tomorrow',
      reviewDay: 'Review the day',
      reviewed: 'Day reviewed',
      overlap: 'Overlaps another task',
      now: 'Happening now',
      late: 'Past, not rated yet',
      untitled: '(Untitled)',
      timeline: "Today's tasks",
      loadingSample: 'Loading sample data…',
    },
    day: {
      title: 'Plan',
      switch: 'Choose day',
      today: 'Today',
      tomorrow: 'Tomorrow',
      date: 'Other date',
      suggestions: 'Suggestions',
      noSuggestions: 'No more suggestions for this day.',
      savedCount: 'Saved {count} tasks.',
      planned: 'Planned',
      nonePlanned: 'No tasks on this day yet.',
      edit: 'Edit',
      addByHand: 'Add by hand',
      add: 'Add task',
      weekTask: 'Week task',
      chooseWeekTask: '(Choose a week task)',
      weekOption: 'Week {week} · {name}',
      name: 'Own name (optional)',
      priority: 'Priority',
      priorityAuto: 'From week task',
      priorityHigh: 'High',
      priorityMedium: 'Medium',
      priorityLow: 'Low',
      keep: 'Keep',
      undo: 'Undo',
    },
    rating: { label: 'Rate {name}', unrated: 'Not rated', levels: 'Completion level' },
    task: {
      close: 'Close',
      desc: 'Description',
      chain: 'Belongs to',
      chainWeekTask: 'Week task',
      chainTactic: 'Tactic',
      chainGoal: 'Goal',
      comment: 'Comment',
      start: 'Start',
      end: 'End',
      save: 'Save',
      saved: 'Saved.',
      moveTo: 'Move to date',
      move: 'Move',
      delete: 'Delete',
      confirmDelete: 'Delete this task',
      cancel: 'Cancel',
      warn: {
        overlap: 'This time overlaps another task.',
        outside_week: "This date is outside the week task's week.",
        non_working_day: 'This is a work task on a non-working day.',
      },
    },
  },
  errors: {
    sync: {
      bad_code:
        'The connection code is not valid. Copy it again from the Manager menu in the Sheet and paste it.',
      wrong_service: 'This code is not for the Plan Sheet. Use the code from the Plan Sheet.',
      not_connected: 'Not connected to the Sheet. Paste the connection code in Settings.',
      conflict:
        'The Sheet was just changed elsewhere, so this sync was postponed. Sync again in a few minutes.',
      network: 'Cannot reach the Sheet. Check your network and try again.',
      timeout: 'The Sheet took too long to answer. Try again in a few minutes.',
      script:
        'The Sheet reported an error. Reopen Apps Script, deploy a new version and try again.',
      no_backup: 'The Sheet has no backup to restore. Sync from this device first.',
      no_safety: 'There is no saved copy to undo. You can only undo right after receiving data.',
    },
    plan: {
      sample: {
        present:
          'Sample data is present, so you cannot connect or sync yet. Clear the sample data in Settings first.',
      },
      day: {
        end_before_start: 'The end time must be after the start time. Fix the times.',
        move_done: 'A finished task cannot be moved. Unmark it as done first.',
        percent: 'Percent must be between 0 and 100. Enter it again.',
        time: 'The time is not valid. Use hours:minutes, for example 08:30.',
        week_task_required: 'Choose a week task for this item.',
      },
      settings: {
        invalid: 'Settings are not valid. Check the times and score thresholds and save again.',
      },
      diary: {
        bad_date: 'The diary date is not valid. Pick the date again.',
        too_long: 'The diary entry is too long. Shorten it and save again.',
      },
    },
    record: {
      not_found: 'This item was not found; it may have been deleted. Go back and reload the list.',
      trashed: 'This item is in the trash. Restore it before editing.',
      async_batch: 'Saving several items at once failed. Try again.',
    },
    storage: {
      aborted: 'Could not save data on this device. Try again.',
      blocked:
        'Cannot open the data because an old Manager tab is still open. Close other tabs and reload.',
      invalid_record:
        'The data has a damaged record, so it was not saved. Try again or restore from the Sheet.',
      open_failed:
        'Cannot open the browser storage. Check private mode or free space, then reload.',
      too_new: 'Data on this device is newer than this app. Update the app.',
      unknown_store: 'Internal error: unknown data table. Update the app.',
    },
    backup: {
      invalid_json: 'The file cannot be read. Choose a Manager backup file.',
      invalid_shape: 'The file has the wrong structure. Choose a Manager backup file.',
      invalid_record: 'The file has a damaged record, so nothing was imported. Use another backup.',
      wrong_format: 'This file is not a Plan backup. Choose the right file.',
      too_new: 'The backup is newer than this app. Update the app.',
      migrate_failed: 'The old backup could not be upgraded. Use another backup.',
    },
  },
  common: { error: { unknown: 'Something went wrong. Please try again.' } },
};
