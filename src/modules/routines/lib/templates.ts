import { EVERY_DAY, WEEKDAYS } from './time'

/** Ready-made routines to start from, and a library of common steps to pick from when building one. */

export interface TemplateStep {
  name: string
  emoji: string
  min: number
  notes?: string
}

export interface Template {
  key: string
  name: string
  emoji: string
  color: string
  cue: string
  start_time: string | null
  days_mask: number
  blurb: string
  steps: TemplateStep[]
}

export const TEMPLATES: Template[] = [
  {
    key: 'morning',
    name: 'Morning routine',
    emoji: '☀️',
    color: 'yellow',
    cue: 'After waking up',
    start_time: '07:00',
    days_mask: EVERY_DAY,
    blurb: 'Wake up, get moving and get ready for the day.',
    steps: [
      { name: 'Drink a glass of water', emoji: '💧', min: 1 },
      { name: 'Make the bed', emoji: '🛏️', min: 2 },
      { name: 'Stretch', emoji: '🧘', min: 5 },
      { name: 'Shower', emoji: '🚿', min: 10 },
      { name: 'Brush teeth', emoji: '🪥', min: 2 },
      { name: 'Get dressed', emoji: '👕', min: 5 },
      { name: 'Breakfast', emoji: '🥣', min: 15 },
      { name: 'Look over today’s plan', emoji: '📋', min: 3 },
    ],
  },
  {
    key: 'evening',
    name: 'Evening wind-down',
    emoji: '🌙',
    color: 'violet',
    cue: 'After dinner',
    start_time: '21:30',
    days_mask: EVERY_DAY,
    blurb: 'Tidy up, get tomorrow ready and slow down for sleep.',
    steps: [
      { name: 'Quick tidy', emoji: '🧹', min: 10 },
      { name: 'Set out clothes for tomorrow', emoji: '👔', min: 3 },
      { name: 'Pack bag', emoji: '🎒', min: 3 },
      { name: 'Check tomorrow’s calendar', emoji: '📅', min: 2 },
      { name: 'Phone on the charger', emoji: '🔌', min: 1 },
      { name: 'Brush teeth', emoji: '🪥', min: 2 },
      { name: 'Skincare', emoji: '🧴', min: 3 },
      { name: 'Read', emoji: '📖', min: 20 },
    ],
  },
  {
    key: 'focus',
    name: 'Focus session',
    emoji: '🎯',
    color: 'blue',
    cue: 'Before deep work',
    start_time: null,
    days_mask: WEEKDAYS,
    blurb: 'Set up, work in a focused block, then take a real break.',
    steps: [
      { name: 'Clear the desk', emoji: '🗂️', min: 2 },
      { name: 'Phone out of reach', emoji: '📵', min: 1 },
      { name: 'Pick one thing to work on', emoji: '✏️', min: 2 },
      { name: 'Focus block', emoji: '🎯', min: 25 },
      { name: 'Break: stand up and walk', emoji: '🚶', min: 5 },
      { name: 'Focus block', emoji: '🎯', min: 25 },
      { name: 'Write down where you stopped', emoji: '📝', min: 2 },
    ],
  },
  {
    key: 'workout',
    name: 'Workout',
    emoji: '💪',
    color: 'red',
    cue: 'After work',
    start_time: '17:30',
    days_mask: 0b0101010,
    blurb: 'Warm up, train, cool down.',
    steps: [
      { name: 'Change into workout clothes', emoji: '👟', min: 3 },
      { name: 'Warm up', emoji: '🔥', min: 5 },
      { name: 'Main workout', emoji: '🏋️', min: 30 },
      { name: 'Cool down', emoji: '🧊', min: 5 },
      { name: 'Stretch', emoji: '🧘', min: 5 },
      { name: 'Drink water', emoji: '💧', min: 1 },
    ],
  },
  {
    key: 'leaving',
    name: 'Leaving the house',
    emoji: '🚪',
    color: 'teal',
    cue: 'Before heading out',
    start_time: null,
    days_mask: 0,
    blurb: 'Nothing forgotten, nothing left on.',
    steps: [
      { name: 'Keys, wallet, phone', emoji: '🔑', min: 1 },
      { name: 'Water bottle', emoji: '💧', min: 1 },
      { name: 'Check stove and lights', emoji: '💡', min: 1 },
      { name: 'Shoes and jacket', emoji: '🧥', min: 2 },
      { name: 'Lock the door', emoji: '🔒', min: 1 },
    ],
  },
  {
    key: 'weekly',
    name: 'Weekly reset',
    emoji: '🔄',
    color: 'green',
    cue: 'Sunday afternoon',
    start_time: '16:00',
    days_mask: 1,
    blurb: 'Clean up the week behind and plan the week ahead.',
    steps: [
      { name: 'Laundry', emoji: '🧺', min: 15 },
      { name: 'Clean the kitchen', emoji: '🍽️', min: 15 },
      { name: 'Take out trash and recycling', emoji: '🗑️', min: 5 },
      { name: 'Plan meals for the week', emoji: '🥗', min: 10 },
      { name: 'Grocery list', emoji: '🛒', min: 5 },
      { name: 'Review the budget', emoji: '💰', min: 10 },
      { name: 'Plan the week’s calendar', emoji: '📅', min: 10 },
    ],
  },
  {
    key: 'bedtime',
    name: 'Bedtime',
    emoji: '😴',
    color: 'gray',
    cue: 'Lights out soon',
    start_time: '22:30',
    days_mask: EVERY_DAY,
    blurb: 'A short, calm path to sleep.',
    steps: [
      { name: 'Screens off', emoji: '📴', min: 1 },
      { name: 'Wash face', emoji: '🧼', min: 2 },
      { name: 'Brush teeth', emoji: '🪥', min: 2 },
      { name: 'Journal: three good things', emoji: '📓', min: 5 },
      { name: 'Breathing', emoji: '🌬️', min: 3 },
    ],
  },
]

/** Common steps offered while adding a step, grouped loosely. */
export const STEP_LIBRARY: TemplateStep[] = [
  { name: 'Drink a glass of water', emoji: '💧', min: 1 },
  { name: 'Make the bed', emoji: '🛏️', min: 2 },
  { name: 'Open the curtains', emoji: '🪟', min: 1 },
  { name: 'Stretch', emoji: '🧘', min: 5 },
  { name: 'Meditate', emoji: '🧠', min: 10 },
  { name: 'Breathing', emoji: '🌬️', min: 3 },
  { name: 'Exercise', emoji: '🏃', min: 20 },
  { name: 'Walk outside', emoji: '🚶', min: 15 },
  { name: 'Shower', emoji: '🚿', min: 10 },
  { name: 'Brush teeth', emoji: '🪥', min: 2 },
  { name: 'Floss', emoji: '🦷', min: 2 },
  { name: 'Skincare', emoji: '🧴', min: 3 },
  { name: 'Shave', emoji: '🪒', min: 5 },
  { name: 'Get dressed', emoji: '👕', min: 5 },
  { name: 'Breakfast', emoji: '🥣', min: 15 },
  { name: 'Make coffee', emoji: '☕', min: 5 },
  { name: 'Take vitamins', emoji: '💊', min: 1 },
  { name: 'Feed the pets', emoji: '🐾', min: 3 },
  { name: 'Water the plants', emoji: '🪴', min: 3 },
  { name: 'Empty the dishwasher', emoji: '🍽️', min: 5 },
  { name: 'Quick tidy', emoji: '🧹', min: 10 },
  { name: 'Look over today’s plan', emoji: '📋', min: 3 },
  { name: 'Check email', emoji: '📧', min: 10 },
  { name: 'Journal', emoji: '📓', min: 5 },
  { name: 'Read', emoji: '📖', min: 20 },
  { name: 'Pray', emoji: '🙏', min: 5 },
  { name: 'Gratitude: three things', emoji: '💛', min: 3 },
  { name: 'Pack bag', emoji: '🎒', min: 3 },
  { name: 'Set out clothes for tomorrow', emoji: '👔', min: 3 },
  { name: 'Phone on the charger', emoji: '🔌', min: 1 },
  { name: 'Screens off', emoji: '📴', min: 1 },
  { name: 'Focus block', emoji: '🎯', min: 25 },
  { name: 'Break', emoji: '☕', min: 5 },
]

/** A small set of emoji to choose from; any emoji can also be typed. */
export const EMOJI_CHOICES = [
  '☀️', '🌙', '🎯', '💪', '🚪', '🔄', '😴', '🧘', '💧', '🛏️', '🚿', '🪥', '👕', '🥣', '☕', '📋', '📖', '📓', '🧹', '🧺',
  '🍽️', '🛒', '💰', '📅', '🏃', '🚶', '🧠', '🙏', '💊', '🐾', '🪴', '🎒', '🔑', '💡', '🔒', '📵', '✏️', '🎵', '🧴', '⭐',
]
