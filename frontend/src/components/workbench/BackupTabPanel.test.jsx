import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import BackupTabPanel from './BackupTabPanel';

describe('BackupTabPanel (ISSUE-107)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    global.fetch = vi.fn((url) => {
      const u = String(url);
      if (u.includes('/api/backup/status')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            default_dest: 'C:\\Users\\Demo\\OneDrive\\Backups\\MeiWenfeng-Classroom',
            resolved_dest: 'C:\\Users\\Demo\\OneDrive\\Backups\\MeiWenfeng-Classroom',
            db_size_mb: 30.25,
            data_size_mb: 0.09,
            snapshots: [
              { name: 'mwf_backup_20261227_035548.zip', size_mb: 18.77, mtime: '2026-12-27 03:55:48' },
            ],
          }),
        });
      }
      if (u.includes('/api/backup/run')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            status: 'success',
            file: 'mwf_backup_20261227_041000.zip',
            size_mb: 18.81,
            resolved_dest: 'C:\\Users\\Demo\\OneDrive\\Backups\\MeiWenfeng-Classroom',
            snapshots: [
              { name: 'mwf_backup_20261227_041000.zip', size_mb: 18.81, mtime: '2026-12-27 04:10:00' },
              { name: 'mwf_backup_20261227_035548.zip', size_mb: 18.77, mtime: '2026-12-27 03:55:48' },
            ],
          }),
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ status: 'ok' }) });
    });
  });

  it('loads backup status, triggers hot backup, and renders updated snapshot list with zero emoji', async () => {
    const { container } = render(<BackupTabPanel />);

    await waitFor(() => {
      expect(screen.getByText('mwf_backup_20261227_035548.zip')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: '立即手动热备' }));

    await waitFor(() => {
      expect(screen.getByText(/热备完成：mwf_backup_20261227_041000\.zip/)).toBeInTheDocument();
      expect(screen.getByText('mwf_backup_20261227_041000.zip')).toBeInTheDocument();
    });

    expect(/\p{Extended_Pictographic}/u.test(container.textContent)).toBe(false);
  });
});
