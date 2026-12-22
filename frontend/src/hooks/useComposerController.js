import { useRef, useState } from 'react';
import { COMMANDS } from '../constants/commands';

const AT_MENTION_COMMANDS = [
  { cmd: '@current_file', desc: '引用当前激活的文件' },
  { cmd: '@workspace', desc: '扫描整个工作区' },
];

/**
 * useComposerController 深模块：
 * 收拢聊天输入区状态、`/` 斜杠指令与 `@` 引用自动补全、键盘导航（ArrowUp/Down/Enter/Tab/Escape）
 * 及多模态待发图片队列，消除 App.jsx ↔ ChatPanel.jsx 之间的零散 props 透传。
 */
export function useComposerController({
  onSend,
  pendingAtmospherePrompt = null,
  onCancelAtmospherePrompt = null,
} = {}) {
  const [inputText, setInputText] = useState('');
  const [showCommandList, setShowCommandList] = useState(false);
  const [filteredCommands, setFilteredCommands] = useState([]);
  const [activeCommandIndex, setActiveCommandIndex] = useState(0);
  const inputRef = useRef(null);

  const selectCommand = (command) => {
    if (!command) return;
    if (command.cmd.startsWith('@')) {
      const parts = inputText.split('@');
      parts.pop();
      setInputText(parts.join('@') + command.cmd + ' ');
    } else {
      setInputText(command.cmd + ' ');
    }
    setShowCommandList(false);
    inputRef.current?.focus();
  };

  const handleInputChange = (e) => {
    const value = e.target.value;
    setInputText(value);

    if (value.startsWith('/')) {
      const query = value.slice(1).toLowerCase();
      const matched = COMMANDS.filter(
        (c) => c.cmd.toLowerCase().includes(query) || c.desc.includes(query),
      );
      setFilteredCommands(matched);
      setShowCommandList(matched.length > 0);
      setActiveCommandIndex(0);
    } else if (value.includes('@')) {
      const parts = value.split('@');
      const query = parts[parts.length - 1].toLowerCase();
      const matched = AT_MENTION_COMMANDS.filter(
        (c) => c.cmd.toLowerCase().includes(query) || c.desc.includes(query),
      );
      setFilteredCommands(matched);
      setShowCommandList(matched.length > 0);
      setActiveCommandIndex(0);
    } else {
      setShowCommandList(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.nativeEvent?.isComposing) return;
    if (showCommandList) {
      if (filteredCommands.length > 0) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setActiveCommandIndex((prev) => (prev + 1) % filteredCommands.length);
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          setActiveCommandIndex((prev) => (prev - 1 + filteredCommands.length) % filteredCommands.length);
          return;
        }
        if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
          e.preventDefault();
          const chosen = filteredCommands[activeCommandIndex] || filteredCommands[0];
          if (chosen) {
            selectCommand(chosen);
          }
          return;
        }
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setShowCommandList(false);
      }
    } else if (e.key === 'Escape' && pendingAtmospherePrompt) {
      e.preventDefault();
      if (onCancelAtmospherePrompt) onCancelAtmospherePrompt();
    } else if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (onSend) onSend();
    }
  };

  return {
    inputText,
    setInputText,
    inputRef,
    showCommandList,
    setShowCommandList,
    filteredCommands,
    activeCommandIndex,
    selectCommand,
    handleInputChange,
    handleKeyDown,
  };
}
