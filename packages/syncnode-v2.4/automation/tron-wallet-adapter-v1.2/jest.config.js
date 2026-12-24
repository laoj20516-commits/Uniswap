module.exports = {
  roots: ['<rootDir>/src'],
  verbose: false,
  preset: 'ts-jest',
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        tsconfig: '<rootDir>/src/tests/tsconfig.json',
      },
    ],
  },
};
