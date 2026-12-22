import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const {
  GITHUB_REPOSITORY: repo,
  UPSTREAM: upstream,
  VERSION: version,
  PREVIOUS: previous,
  TARGET: target
} = process.env
assert([version, upstream, previous].every((v) => /^\d+\.\d+\.\d+$/.test(v)))
const diff = JSON.parse(readFileSync('changes.json', 'utf8'))
assert.equal(diff.status, 'ahead')
assert.equal(diff.commits.at(-1).sha, target)

const changes = new Set()
for (const { commit } of diff.commits) {
  for (const line of commit.message.split('\n')) {
    const summary = line.match(/^发行说明[：:]\s*(.{1,120})$/u)?.[1]
    if (summary && /\p{Script=Han}/u.test(summary) && !/[<>@[\]]|https?:/i.test(summary)) {
      changes.add(summary)
    }
  }
}

const paths = diff.files.map((file) => file.filename)
if (paths.includes('package.json')) {
  changes.add(`同步官方稳定版 v${upstream} 的代码。`)
}
if (!changes.size) {
  const areas = [
    [/sidebar|worktree-list/, '侧栏与工作区'],
    [/native-chat|agent-session/, '聊天与会话'],
    [/terminal|pty\//, '终端'],
    [/editor\//, '编辑器'],
    [/settings\//, '设置'],
    [/updater|update-card|personal\/manifest/, '客户端更新'],
    [/nsis|personal-builder/, '安装程序'],
    [/i18n\//, '界面翻译'],
    [/^\.github\//, '构建与发布流程']
  ]
    .filter(([pattern]) => paths.some((p) => pattern.test(p)))
    .map(([, name]) => name)
  changes.add(
    areas.length
      ? `本次改动涉及${areas.join('、')}。`
      : '本次为个人版维护更新，详细改动请查看下方代码对比。'
  )
}
const bullets = [...changes].map((change) => `- ${change}`)
const base = `基于官方 Orca v${upstream}，适用于 Windows x64。`
const compare = `https://github.com/${repo}/compare/personal-v${previous}...${target}`
const markdown = [
  '## 本次更新',
  '',
  ...bullets,
  '',
  base,
  '',
  `[查看自个人版 v${previous} 以来的完整改动](${compare})`
]
writeFileSync('notes.md', `${markdown.join('\n')}\n`)
writeFileSync(
  'summary.txt',
  [...bullets.slice(0, 4).map((s) => `• ${s.slice(2)}`), base].join('\n')
)
