import React from 'react';
import { LAUNCHER_GROUPS } from './workbenchRegistry';

/**
 * UI 2.0 Phase 2 (ISSUE-79): 右侧工作台「开始」磁贴启动台
 * 按「课堂与导师 / 知识与教务 / 系统与配置」三组呈现精简一级模块磁贴
 * 所有磁贴与图标均由 WorkbenchRegistry 单一真源驱动 (ISSUE-109)
 */
export default function LauncherGrid({ onLaunchModule }) {
  return (
    <div className="workbench-launcher" aria-label="工作台开始页">
      {LAUNCHER_GROUPS.map((group) => (
        <section key={group.key} className="launcher-section">
          <h4 className="launcher-section-title">{group.title}</h4>
          <div className="launcher-grid">
            {group.items.map((item) => (
              <button
                key={item.id}
                type="button"
                className="launcher-tile"
                onClick={() => onLaunchModule && onLaunchModule(item.id)}
                title={item.desc}
              >
                <span className="launcher-tile-icon">{item.icon}</span>
                <span className="launcher-tile-label">{item.label}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
