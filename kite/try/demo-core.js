/* The pretend computer behind the "Try it live" pages: a small project in memory, a few shell commands and the script of the
   demo agents. No page in here, so test.js can run it. Nothing is read from or written to the visitor's computer. */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.TryCore = make(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const START = {
    'README.md': '# rocket-app\n\nCounts down and lifts off.\n',
    'notes.txt': 'buy coins\nfix the countdown\n',
    'package.json': '{\n  "name": "rocket-app",\n  "scripts": { "test": "node --test", "start": "node src/server.js" }\n}\n',
    'src/abort.js': 'module.exports = () => console.log(\'abort\');\n',
    'src/launch.js': 'function countdown(n) {\n  return n > 0 ? [n, ...countdown(n - 1)] : [\'lift off\'];\n}\n\nmodule.exports = { countdown };\n',
    'src/server.js': 'const { countdown } = require(\'./launch\');\n\nrequire(\'http\').createServer((req, res) => {\n  res.end(countdown(10).join(\'\\n\'));\n}).listen(3000);\n',
  };
  const AGENTS = { claude: 'Claude Code', codex: 'Codex', gemini: 'Gemini CLI', opencode: 'OpenCode' };
  const HELP = [
    ['ls, cd, cat <file>', 'look around the project'],
    ['echo text > file', 'write a file'],
    ['git status, diff, log, commit', 'what changed'],
    ['npm test, npm start', 'run something'],
    ['node src/launch.js', 'count down'],
    ['claude, codex, gemini', 'start a demo agent'],
    ['clear, exit', 'tidy up'],
  ];

  /** which lines went and came: [' ' | '-' | '+', text] */
  function diff(before, after) {
    const a = before ? before.replace(/\n$/, '').split('\n') : [], b = after ? after.replace(/\n$/, '').split('\n') : [];
    const best = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
    for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) best[i][j] = a[i] === b[j] ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
    const out = [];
    let i = 0, j = 0;
    while (i < a.length || j < b.length) {
      if (i < a.length && j < b.length && a[i] === b[j]) { out.push([' ', a[i]]); i++; j++; }
      else if (i < a.length && (j >= b.length || best[i + 1][j] >= best[i][j + 1])) out.push(['-', a[i++]]);
      else out.push(['+', b[j++]]);
    }
    return out;
  }

  /** words of a command line, with quotes; > and >> stand alone */
  function words(line) {
    const out = [];
    for (const m of line.matchAll(/"([^"]*)"|'([^']*)'|(>>?)|([^\s"'>]+)/g)) out.push(m[3] ? { op: m[3] } : m[1] ?? m[2] ?? m[4]);
    return out;
  }

  function project() {
    const files = new Map(Object.entries(START));
    let saved = new Map(files);
    const log = [['c77a882', 'start']];

    const isDir = p => p === '' || [...files.keys()].some(f => f.startsWith(p + '/'));
    /** a path as typed, from the folder cwd; null when it leaves the project */
    const resolve = (cwd, typed = '') => {
      const parts = /^([\\/]|[a-z]:)/i.test(typed) ? null : cwd ? cwd.split('/') : [];
      if (!parts) return null;
      for (const p of typed.split(/[\\/]+/)) {
        if (!p || p === '.') continue;
        if (p !== '..') parts.push(p);
        else if (!parts.length) return null;
        else parts.pop();
      }
      return parts.join('/');
    };
    const list = dir => {
      const start = dir ? dir + '/' : '';
      const names = new Set([...files.keys()].filter(f => f.startsWith(start)).map(f => { const rest = f.slice(start.length); return rest.includes('/') ? rest.split('/')[0] + '/' : rest; }));
      return [...names].sort((a, b) => b.endsWith('/') - a.endsWith('/') || a.localeCompare(b));
    };
    /** [{ path, code: 'M' | '??' | 'D', lines }] */
    const changes = () => [...new Set([...saved.keys(), ...files.keys()])].sort().filter(p => saved.get(p) !== files.get(p)).map(path => ({
      path, code: !saved.has(path) ? '??' : !files.has(path) ? 'D' : 'M', lines: diff(saved.get(path), files.get(path)),
    }));
    const commit = message => {
      const n = changes().length;
      if (!n) return null;
      const id = Math.floor(Math.random() * 0xfffffff).toString(16).padStart(7, '0');
      log.unshift([id, message]); saved = new Map(files);
      return { id, n };
    };
    const write = (path, text) => { files.set(path, text.slice(0, 20000)); };

    const countdown = n => Array.from({ length: n }, (_, i) => [260, String(n - i)]).concat([[260, 'lift off', 'ok']]);
    const TESTS = [[500, '✔ counts down to lift off'], [350, '✔ zero lifts off at once'], [350, '✔ the server answers'], [250, '3 passed, 0 failed', 'ok']];

    /** What one command does: { out: [[text, look]], cwd, clear, exit, agent, steps: [[ms, text, look]], end, forever } */
    function run(cwd, line) {
      const say = (text, look) => ({ out: [[text, look]] });
      const w = words(line);
      const at = w.findIndex(x => x.op);
      const target = at >= 0 ? w[at + 1] : null, append = at >= 0 && w[at].op === '>>';
      const args = (at >= 0 ? w.slice(0, at) : w).filter(x => typeof x === 'string');
      const cmd = (args.shift() || '').toLowerCase();
      const plain = args.filter(a => !/^-/.test(a));
      if (!cmd) return { out: [] };
      if (at >= 0) {
        if (!['echo', 'write-output'].includes(cmd) || typeof target !== 'string') return say('In this demo > only works like this: echo text > file.txt', 'bad');
        const p = resolve(cwd, target);
        if (!p || isDir(p)) return say(`Cannot write to '${target}'.`, 'bad');
        if (!files.has(p) && files.size >= 60) return say('The pretend disk is full.', 'bad');
        write(p, (append ? files.get(p) || '' : '') + args.join(' ') + '\n');
        return { out: [] };
      }
      switch (cmd) {
        case 'help': case '?': case 'get-help':
          return { out: [...HELP.map(([c, t]) => [c.padEnd(31) + t]), ['A pretend project in your browser. Nothing here touches your files.', 'dim']] };
        case 'ls': case 'dir': case 'gci': case 'get-childitem': {
          const p = resolve(cwd, plain[0]);
          if (p === null || !isDir(p)) return say(`Cannot find path '${plain[0]}'.`, 'bad');
          return { out: list(p).map(n => [n, n.endsWith('/') ? 'key' : '']) };
        }
        case 'cd': case 'sl': case 'set-location': {
          const p = plain[0] === '~' || !plain[0] ? '' : resolve(cwd, plain[0]);
          if (p === null) return say('The demo ends here: there is only the rocket-app folder.', 'dim');
          return isDir(p) ? { out: [], cwd: p } : say(`Cannot find path '${plain[0]}'.`, 'bad');
        }
        case 'pwd': case 'gl': case 'get-location': return say('C:\\rocket-app' + (cwd ? '\\' + cwd.replace(/\//g, '\\') : ''));
        case 'cat': case 'type': case 'gc': case 'get-content': {
          if (!plain[0]) return say('Which file? For example: cat README.md', 'bad');
          const p = resolve(cwd, plain[0]);
          return files.has(p) ? say(files.get(p).replace(/\n$/, '')) : say(`Cannot find path '${plain[0]}'.`, 'bad');
        }
        case 'rm': case 'del': case 'ri': case 'remove-item': {
          const p = plain[0] ? resolve(cwd, plain[0]) : null;
          const gone = p ? [...files.keys()].filter(f => f === p || f.startsWith(p + '/')) : [];
          if (!gone.length) return say(`Cannot find path '${plain[0] || ''}'.`, 'bad');
          gone.forEach(f => files.delete(f));
          return { out: [], cwd: isDir(cwd) ? cwd : '' };
        }
        case 'echo': case 'write-output': case 'write-host': return say(args.join(' '));
        case 'clear': case 'cls': case 'clear-host': return { out: [], clear: true };
        case 'exit': return { out: [], exit: true };
        case 'date': case 'get-date': return say(new Date().toLocaleString());
        case 'whoami': return say('demo\\you');
        case 'claude': case 'codex': case 'gemini': case 'opencode': return { out: [], agent: cmd, task: args.filter(a => !/^-/.test(a)).join(' ') };
        case 'git': return git(args);
        case 'npm':
          if (args[0] === 'test' || args[0] === 't' || args[1] === 'test') return { out: [['> node --test', 'dim']], steps: TESTS };
          if (args[0] === 'start' || args[1] === 'start') return { out: [['> node src/server.js', 'dim']], steps: [[500, 'listening on port 3000 (pretend, Ctrl+C or Stop ends it)']], forever: true };
          if (args[0] === 'run' && args[1] === 'build') return { out: [['> build', 'dim']], steps: [[700, 'building part 1'], [500, 'building part 2'], [700, 'error in src/abort.js, line 1', 'bad']], end: 'error' };
          return say('Try npm test, npm start or npm run build.', 'dim');
        case 'node': {
          const p = plain[0] ? resolve(cwd, plain[0]) : null;
          if (!files.has(p)) return say(plain[0] ? `Cannot find module '${plain[0]}'` : 'Try node src/launch.js', 'bad');
          if (p === 'src/server.js') return { out: [], steps: [[500, 'listening on port 3000 (pretend, Ctrl+C or Stop ends it)']], forever: true };
          if (p === 'src/launch.js') return { out: [], steps: countdown(5) };
          return { out: [], steps: [[300, p === 'src/abort.js' ? 'abort' : 'This demo only plays src/launch.js and src/server.js.', 'dim']] };
        }
        default:
          return { out: [[`${cmd} : The term '${cmd}' is not recognized.`, 'bad'], ['This is a small demo. Type help to see what it knows.', 'dim']] };
      }
    }
    function git(args) {
      const c = changes();
      switch (args[0]) {
        case 'status':
          if (!c.length) return { out: [['nothing to commit, working tree clean']] };
          return { out: c.map(x => [`${x.code === '??' ? '??' : ' ' + x.code} ${x.path}`, 'bad']) };
        case 'diff':
          if (!c.length) return { out: [] };
          return { out: c.flatMap(x => [[`${x.path}`, 'key'], ...x.lines.filter(l => l[0] !== ' ').map(l => [l[0] + ' ' + l[1], l[0] === '+' ? 'ok' : 'bad'])]) };
        case 'log': return { out: log.map(([id, m], i) => [`${id}${i ? '' : ' (HEAD -> main)'} ${m}`]) };
        case 'add': return { out: [] };
        case 'commit': {
          const m = args.filter(a => !/^-/.test(a)).join(' ') || 'update';
          const done = commit(m);
          return { out: [[done ? `[main ${done.id}] ${m}\n ${done.n} file${done.n > 1 ? 's' : ''} changed` : 'nothing to commit, working tree clean']] };
        }
        case 'push': return { out: [['There is no internet in this demo, so nothing is pushed.', 'dim']] };
        default: return { out: [['Try git status, git diff, git log or git commit -m "text".', 'dim']] };
      }
    }

    /** what Tab can finish */
    function complete(cwd, line) {
      const m = line.match(/^(.*\s)?(\S*)$/), typed = m[2];
      const cut = Math.max(typed.lastIndexOf('/'), typed.lastIndexOf('\\')) + 1;
      const dir = resolve(cwd, typed.slice(0, cut));
      const from = m[1] ? (dir === null ? [] : list(dir).map(n => typed.slice(0, cut) + n)) : ['help', 'ls', 'cat ', 'cd ', 'clear', 'git ', 'npm test', 'node ', 'claude', 'codex', 'gemini', 'exit'];
      const hits = from.filter(n => n.toLowerCase().startsWith(typed.toLowerCase()));
      return typed && hits.length ? (m[1] || '') + hits[0] : line;
    }

    /** The demo agent's script for a task. There is no AI: the words of the task only choose one of five scripts. */
    function plan(task) {
      const short = task.length > 60 ? task.slice(0, 57) + '...' : task;
      const has = re => re.test(task);
      const tests = { title: 'Run this command?', command: 'npm test', steps: TESTS };
      if (has(/\b(delete|remove|clean ?up|lösch\w*|entfern\w*|aufräum\w*)/i)) return {
        steps: [[700, 'Looking for what is not needed'], [900, 'notes.txt is not used by the code']],
        ask: { title: 'Run this command?', command: 'Remove-Item notes.txt', risk: 'Careful: deletes files', steps: [[500, 'notes.txt is gone', 'dim']] },
        apply: null, after: () => files.delete('notes.txt'), done: 'Deleted one file. git commit keeps the change.',
      };
      if (has(/\b(dark|light|theme|colou?rs?|design|css|dunkel\w*|farbe\w*)\b/i)) return {
        steps: [[700, 'Reading src/server.js'], [900, 'Writing src/theme.css']], ask: tests,
        apply: () => write('src/theme.css', ':root { color-scheme: light dark; }\n\nbody { background: Canvas; color: CanvasText; }\n'), done: 'Added src/theme.css with a dark and a light look.',
      };
      if (has(/\b(readme|docs?|document\w*|describe|dokument\w*|anleitung)\b/i)) return {
        steps: [[700, 'Reading README.md'], [900, 'Editing README.md']], ask: { title: 'Run this command?', command: 'git diff README.md', steps: [[400, '+ ## Start', 'ok'], [100, '+ npm start', 'ok']] },
        apply: () => { const t = files.get('README.md') || ''; if (!t.includes('## Start')) write('README.md', t + '\n## Start\n\nnpm start\n'); }, done: 'The README now says how to start it.',
      };
      if (has(/\b(tests?|testen|fix\w*|bugs?|errors?|broken|repair|reparier\w*|fehler)\b/i)) return {
        steps: [[700, 'Reading src/launch.js'], [800, 'Found it: countdown(-1) lifts off at once'], [800, 'Editing src/launch.js']], ask: tests,
        apply: () => { const t = files.get('src/launch.js') || ''; if (!t.includes('Number.isInteger')) write('src/launch.js', t.replace('function countdown(n) {\n', 'function countdown(n) {\n  if (!Number.isInteger(n) || n < 0) throw new Error(\'count from 0 or more\');\n')); }, done: 'Fixed the countdown in src/launch.js.',
      };
      return {
        steps: [[700, 'Reading the project'], [900, 'Writing the task into notes.txt']], ask: tests,
        apply: () => write('notes.txt', (files.get('notes.txt') || '') + short.replace(/\s+/g, ' ') + '\n'), done: 'Your task is in notes.txt. A real agent would write the code now.',
      };
    }

    return { files, run, changes, commit, complete, plan, list, head: p => saved.get(p) };
  }
  return { project, diff, words, AGENTS };
});
