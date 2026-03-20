// Minimal mock for expo-haptics used in Jest tests.
// Provided so that shared Jest setup can jest.mock('expo-haptics') without requiring the real native module.
module.exports = {
  impactAsync: jest.fn(),
  notificationAsync: jest.fn(),
  ImpactFeedbackStyle: {},
  NotificationFeedbackType: {},
};

