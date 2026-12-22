import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import { useComposerController } from './useComposerController';

function ComposerHarness({ onSend = vi.fn(), pendingAtmospherePrompt = null, onCancelAtmospherePrompt = vi.fn() }) {
  const composer = useComposerController({
    onSend,
    pendingAtmospherePrompt,
    onCancelAtmospherePrompt,
  });

  return (
    <div>
      <textarea
        data-testid="composer-input"
        ref={composer.inputRef}
        value={composer.inputText}
        onChange={composer.handleInputChange}
        onKeyDown={composer.handleKeyDown}
      />
      <div data-testid="popup-open">{String(composer.showCommandList)}</div>
      <div data-testid="active-idx">{String(composer.activeCommandIndex)}</div>
      <div data-testid="active-cmd">
        {composer.filteredCommands[composer.activeCommandIndex]?.cmd || ''}
      </div>
    </div>
  );
}

describe('useComposerController deep module', () => {
  it('filters slash commands, navigates with ArrowDown/ArrowUp, and selects on Enter without sending', () => {
    const onSend = vi.fn();
    const { getByTestId } = render(<ComposerHarness onSend={onSend} />);
    const input = getByTestId('composer-input');

    fireEvent.change(input, { target: { value: '/' } });
    expect(getByTestId('popup-open').textContent).toBe('true');
    const firstCmd = getByTestId('active-cmd').textContent;

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(getByTestId('active-idx').textContent).toBe('1');
    const secondCmd = getByTestId('active-cmd').textContent;
    expect(secondCmd).not.toBe(firstCmd);

    fireEvent.keyDown(input, { key: 'ArrowUp' });
    expect(getByTestId('active-idx').textContent).toBe('0');

    fireEvent.keyDown(input, { key: 'Enter' });
    expect(input.value).toBe(`${firstCmd} `);
    expect(getByTestId('popup-open').textContent).toBe('false');
    expect(onSend).not.toHaveBeenCalled();
  });

  it('supports @ mention completion and sends on plain Enter when popup is closed', () => {
    const onSend = vi.fn();
    const { getByTestId } = render(<ComposerHarness onSend={onSend} />);
    const input = getByTestId('composer-input');

    fireEvent.change(input, { target: { value: '请看 @cur' } });
    expect(getByTestId('popup-open').textContent).toBe('true');
    expect(getByTestId('active-cmd').textContent).toBe('@current_file');

    fireEvent.keyDown(input, { key: 'Tab' });
    expect(input.value).toBe('请看 @current_file ');
    expect(getByTestId('popup-open').textContent).toBe('false');

    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it('cancels pendingAtmospherePrompt on Escape when command popup is closed', () => {
    const onCancel = vi.fn();
    const { getByTestId } = render(
      <ComposerHarness
        pendingAtmospherePrompt={{ targetMode: 'study' }}
        onCancelAtmospherePrompt={onCancel}
      />
    );
    const input = getByTestId('composer-input');

    fireEvent.keyDown(input, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
