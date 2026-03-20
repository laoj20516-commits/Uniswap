// Minimal mock for expo-haptics used by shared Jest setup.
module.exports = {
  impactAsync: jest.fn(),
  notificationAsync: jest.fn(),
  ImpactFeedbackStyle: {},
  NotificationFeedbackType: {},
};

