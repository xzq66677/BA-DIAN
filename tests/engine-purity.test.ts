/**
 * 引擎纯净度守卫（审查项 P1-2.2）
 *
 * AGENTS.md「功能扩展性通用要求」：引擎与 UI 主流程不得堆叠具体业务名称分支。
 * 本测试把这条规则变成可执行的断言：engine.ts 的非注释代码里不得出现
 * 具体角色 / 延迟事件 / 回合前触发 / 技能判定种类的字面量——
 * 这些差异只允许出现在角色文件与注册表（deferred-registry / round-triggers / statuses）里。
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const engineSrc = readFileSync(resolve(here, '../shared/src/engine.ts'), 'utf8');

/** 去掉块注释与行注释，只检查代码 */
const code = engineSrc
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .split('\n')
  .filter((line) => !/^\s*\/\//.test(line))
  .join('\n');

describe('引擎纯净度：engine.ts 不含具体业务名分支', () => {
  const forbidden: Array<[string, RegExp]> = [
    ['伍六七三刀事件', /'wuliuqi-slash'/],
    ['大伊万事件', /'ivan'/],
    ['暴走触发', /'berserk'\s*[,;)\]}]/],
    ['自爆触发', /'selfdestruct'/],
    ['五连鞭判定', /'whip5'/],
    ['不讲武德判定', /'bujiangwude'/],
    ['高塔自伤标签', /'tower-self'/],
    ['角色中文名', /大屁孩|伍六七|大伊万|马保国|老虎机|吹箫哥|五条悟/],
  ];
  for (const [name, re] of forbidden) {
    it(`不含 ${name}`, () => {
      expect(code).not.toMatch(re);
    });
  }

  it('终局让路 / 蓄力锁定 / 平局顺延均通过注册表元数据判断', () => {
    expect(code).toContain('deferredMeta(');
    expect(code).toContain('lethalToOpponent');
    expect(code).toContain('rerollTie');
    expect(code).toContain('roundTriggers()');
  });
});
