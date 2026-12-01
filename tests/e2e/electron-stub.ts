import path from 'node:path';

const userData =
  process.env.RIMU_TEST_USER_DATA ?? path.join(process.cwd(), '.rimu-e2e-userdata');

export const app = {
  getPath: (name: string): string =>
    name === 'documents' ? path.join(userData, 'Documents') : userData,
  setPath: (): void => {},
  getName: () => 'RIMU',
  getVersion: () => '0.0.0-test',
  isPackaged: false,
};

export default { app };
