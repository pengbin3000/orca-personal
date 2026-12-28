import { execFileSync } from 'node:child_process'
import { appendFileSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const { GITHUB_REPOSITORY: repo, GITHUB_OUTPUT: output, GITHUB_REF_NAME: branch } = process.env
assert(repo && repo.toLowerCase() !== 'stablyai/orca' && branch === 'personal-release')
const run = (cmd, ...args) =>
  execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).trim()
const git = (...args) => run('git', ...args)
const api = (...args) => run('gh', 'api', ...args)
const marker = '<!-- orca-personal-merge-block -->'
const blocks = api(
  '--paginate',
  `repos/${repo}/issues?state=open&per_page=100`,
  '--jq',
  `.[] | select(.user.login=="github-actions[bot]" and (.body // "" | startswith("${marker}"))) | .html_url`
)
if (blocks) {
  console.log('Merge paused until resolved:', blocks)
  process.exit(0)
}
const upstream = 'stablyai/orca'
const latest = JSON.parse(api(`repos/${upstream}/releases/latest`))
const tag = latest.tag_name
const version = tag.slice(1)
const current = JSON.parse(readFileSync('package.json', 'utf8')).version
assert(/^v\d+\.\d+\.\d+$/.test(tag) && /^\d+\.\d+\.\d+$/.test(current))
assert(!latest.draft && !latest.prerelease)
const latestPersonal = JSON.parse(api(`repos/${repo}/releases/latest`))
// Personal 1.4.325 was withdrawn. Wait for the next upstream release and keep its tag as
// the comparison base so we neither reuse the version nor repeat its release notes.
if (version === '1.4.324' && current === version) {
  console.log('Waiting for an upstream release newer than', tag)
  process.exit(0)
}
const previous =
  latestPersonal.tag_name === 'personal-v1.4.324'
    ? '1.4.325'
    : latestPersonal.tag_name.match(/^personal-v(\d+\.\d+\.\d+)$/)?.[1]
assert(previous && /^[0-9a-f]{40}$/.test(latestPersonal.target_commitish))
const [major, minor, patch] = version.split('.').map(Number)
const [prevMajor, prevMinor, prevPatch] = previous.split('.').map(Number)
const personal =
  major === prevMajor && minor === prevMinor
    ? `${major}.${minor}.${Math.max(patch, prevPatch + 1)}`
    : version
if (current !== version) {
  const difference = version
    .split('.')
    .map((v, i) => Number(v) - Number(current.split('.')[i]))
    .find(Boolean)
  assert(difference > 0, 'Refusing to downgrade')
  const base = `v${current}`
  try {
    git(
      'fetch',
      '--no-tags',
      '--depth=1',
      'https://github.com/stablyai/orca.git',
      ...[base, tag].map((t) => `refs/tags/${t}:refs/personal/${t}`)
    )
    const next = git('rev-parse', `refs/personal/${tag}^{commit}`)
    let result
    try {
      result = git(
        'merge-tree',
        '--name-only',
        '--write-tree',
        `--merge-base=refs/personal/${base}^{commit}`,
        'HEAD',
        next
      )
    } catch (e) {
      if (e.status !== 1) {
        throw e
      }
      result = e.stdout.trim()
      const conflicts = result.split('\n\n')[0].split('\n').slice(1)
      if (!conflicts.length || conflicts.some((path) => !path.startsWith('.github/workflows/'))) {
        throw e
      }
    }
    const tree = result.split('\n')[0]
    assert(/^[a-f0-9]{40}$/.test(tree))
    git('read-tree', tree)
    // Upstream's scheduled jobs and publishing credentials belong to the upstream project.
    git('restore', '--source=HEAD', '--staged', '--', '.github/workflows', '.github/personal')
    assert.equal(JSON.parse(git('show', ':package.json')).version, version)
    // Keep shallow upstream parents out of the fork. The next merge uses this exact release as its base.
    const commit = git(
      'commit-tree',
      git('write-tree'),
      '-p',
      'HEAD',
      '-m',
      `Merge Orca ${tag} (${next})`
    )
    git('push', 'origin', `${commit}:refs/heads/${branch}`)
    appendFileSync(output, `sha=${commit}\n`)
  } catch (error) {
    const url = `https://github.com/${repo}/actions/runs/${process.env.GITHUB_RUN_ID}`
    const body = [
      marker,
      `@${repo.split('/')[0]}`,
      `同步 ${base} → ${tag} 失败，已暂停后续合并。`,
      url,
      '解决冲突并将结果推送到 personal-release 后关闭此 Issue。下次定时运行将恢复。'
    ].join('\n\n')
    api(
      `repos/${repo}/issues`,
      '-f',
      `title=Orca Personal 合并暂停 ${tag}`,
      '-f',
      `body=${body}`,
      '-f',
      `assignees[]=${repo.split('/')[0]}`
    )
    throw error
  }
} else {
  if (latestPersonal.target_commitish === git('rev-parse', 'HEAD')) {
    console.log('No changes since', latestPersonal.tag_name)
    process.exit(0)
  }
  appendFileSync(output, `sha=${git('rev-parse', 'HEAD')}\n`)
}
const installer = latest.assets.find((a) => a.name === 'orca-windows-setup.exe')
assert(/^sha256:[a-f0-9]{64}$/.test(installer?.digest))
appendFileSync(
  output,
  `previous=${previous}\nupstream=${version}\nversion=${personal}\ndigest=${installer.digest.slice(7)}\n`
)
