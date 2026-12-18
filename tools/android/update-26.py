# Source-built Android 14 x86_64 only. All interaction goes through the visible app.
import hashlib
import os
from pathlib import Path
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

PACKAGE = 'app.abyssprotocol.training'
VERSIONS = {24: '0.1.1', 25: '0.1.2', 26: '0.1.3'}
SERIAL = 'emulator-5554'


def mark(message):
    os.write(3, (message + '\n').encode())


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def run(*args, timeout=45, data=b'', check=True):
    result = subprocess.run(args, input=data, capture_output=True, timeout=timeout)
    if check:
        require(result.returncode == 0, f'{Path(args[0]).name} failed ({result.returncode})')
    return result


def digest(path):
    with path.open('rb') as source:
        return hashlib.sha256(source.read()).hexdigest()


def adb(*args):
    return run('adb', '-s', SERIAL, *args, timeout=90 if args[0] == 'install' else 25).stdout


def shell(*args):
    return adb('shell', *args).decode().strip()


def guard(name):
    names = adb('emu', 'avd', 'name').decode().splitlines()
    require(names and names[0] == name and
            any(shell('getprop', prop) == '1' for prop in ('ro.boot.qemu', 'ro.kernel.qemu')),
            'Not the fresh emulator')
    require(shell('getprop', 'ro.build.version.sdk') == '34' and
            'x86_64' in shell('getprop', 'ro.product.cpu.abilist').split(','),
            'Android 14 with x86_64 support required')


def offline(name):
    guard(name)
    require(shell('settings', 'get', 'global', 'airplane_mode_on') == '1'
            and 'default ' not in shell('ip', 'route'), 'Emulator is not offline')


def install(name, copies, code):
    offline(name)
    path, expected = copies[code]
    require(digest(path) == expected, 'Signed copy changed')
    update = ['-r'] if code == 26 else []
    require(b'Success' in adb('install', *update, str(path)), 'Installation failed')
    info = shell('dumpsys', 'package', PACKAGE)
    require(re.search(rf'\bversionCode={code}\b', info) and
            re.search(rf'^\s*versionName={re.escape(VERSIONS[code])}\s*$', info, re.M), 'Installed version mismatch')
    uid = re.search(r'^\s*(?:userId|appId)=(\d+)', info, re.M)
    stamp = re.search(r'^\s*firstInstallTime=(.+)$', info, re.M)
    require(uid and stamp, 'Missing install identity')
    return uid[1], stamp[1]


def launch():
    shell('am', 'force-stop', PACKAGE)
    require('Status: ok' in shell('am', 'start', '-W', '-n', PACKAGE + '/.MainActivity'),
            'Cold launch failed')


# UI flow adapted from tools/android/update-25.sh.

def screen():
    for _ in range(6):
        try:
            adb('shell', 'uiautomator', 'dump', '/sdcard/window.xml')
            root = ET.fromstring(adb('exec-out', 'cat', '/sdcard/window.xml'))
            items = []
            for node in root.iter('node'):
                a = node.attrib
                if a.get('package') != PACKAGE:
                    continue
                bounds = list(map(int, re.findall(r'\d+', a['bounds'])))
                for field in ('text', 'content-desc'):
                    label = ' '.join(a.get(field, '').upper().split())
                    if label:
                        items.append((label, bounds, a))
            if items:
                return items
        except (ET.ParseError, subprocess.CalledProcessError, subprocess.TimeoutExpired):
            pass
        time.sleep(1)
    raise RuntimeError('App UI unavailable')

def touch(item):
    x, y, r, b = item[1]
    assert item[2].get('enabled') != 'false'
    adb('shell', 'input', 'tap', str((x+r)//2), str((y+b)//2))
    time.sleep(0.65)

def scroll():
    adb('shell', 'input', 'swipe', '515', '1670', '515', '1050', '650')
    time.sleep(0.6)

def find(pattern, move=False, tap=False):
    for attempt in range(16 if move else 6):
        items = screen()
        for item in items:
            # Only scrolling targets can be hidden by the bottom navigation.
            # Fixed onboarding actions and tabs are themselves in that region.
            if re.fullmatch(pattern, item[0]) and (not (tap and move) or 70 < (item[1][1]+item[1][3])/2 < 2180):
                if tap:
                    touch(item)
                return item, items
        if move:
            scroll()
        else:
            time.sleep(0.5)
    mark('Missing UI checkpoint at line %d' % sys._getframe(1).f_lineno)
    raise RuntimeError('Expected control missing')

def press(pattern, move=False):
    if pattern in ('QUESTS', 'STATUS', 'PROGRESS'):
        pattern += r'(?:[, ].*)?'
    find(pattern, move, True)

def status_xp():
    press('STATUS')
    item,_ = find(r'\d+ / \d+ XP', True)
    current, required = map(int, re.findall(r'\d+',item[0]))
    assert required == 200 and 0 <= current < required
    return current

def progress(total, sets):
    press('PROGRESS')
    _,items = find(str(total) + ' TOTAL XP')
    labels = [it[0] for it in items]
    mark('Checking workout and set counters')
    assert labels[labels.index('WORKOUTS')-1] == ('1' if total else '0')
    assert labels[labels.index('SETS')-1] == str(sets)
    if total:
        # WORKOUTS above counts persisted records. Android can expose one row
        # through both the accessible parent and individual Text descendants.
        # Compare the same session metadata across versions, not node counts.
        metadata = r'\d+ MIN · \d+ EXERCISES · PERFECT'
        row,_ = find('.*' + metadata + '.*', True)
        return re.search(metadata, row[0])[0]

def train():
    press('BUILD STRENGTH.*')
    press('CONTINUE')
    find('DECLARE CURRENT LEVEL')
    press('CONTINUE')
    press('10 MIN.*')
    press('CONTINUE')
    press('DAILY.*')
    press('CONTINUE')
    press('AWAKEN SYSTEM')
    mark('Checking onboarding and movement baseline')
    find('PAIN DURING MOVEMENT')
    press('SEAL PLAYER PARAMETERS', True)
    find('PLAYER CALIBRATION')
    for _ in range(5):
        press(r'◇\s*CLEAR.*', True)
    press('SEAL MOVEMENT BASELINE', True)
    find('PLAYER PROFILE')
    press('USE GENERAL PROFILE', True)
    find('WELCOME, PLAYER')
    mark('Checking zero starting balance and empty archive')
    assert status_xp() == 0
    progress(0, 0)
    press('QUESTS')
    press('SYNC DAILY READINESS', True)
    press('ENERGY: STABLE.*', True)
    press('SLEEP: GOOD.*', True)
    press('SORENESS: NONE.*', True)
    press('SYNC READINESS', True)
    mark('Starting daily quest through the briefing')
    press('BEGIN QUEST', True)
    press('ACCEPT DIRECTIVE', True)
    initial,_ = find(r'0 / \d+ SETS')
    count = int(initial[0].split()[2])
    assert 0 < count < 32
    mark('Completing prescribed sets using workout controls')
    for _ in range(80):
        items = screen()
        def match(pattern):
            return next((it for it in items if re.fullmatch(pattern, it[0]) and
                         it[2].get('enabled') != 'false' and it[1][3]-it[1][1] >= 28 and
                         60 < (it[1][1]+it[1][3])/2 < 2350), None)
        # A tap can miss a partly visible control. Only completion feedback
        # ends the workout. Compare actual recorded sets with the initial plan.
        if match('PERFECT') and any(it[0] in ('ALL SETS LOGGED', 'REWARD AFTER FEEDBACK') for it in items):
            mark('Feedback available before save')
            break
        skip = match('SKIP RECOVERY')
        timer = match(r'START \d+ SEC TIMER')
        complete = match('SET COMPLETE|COMPLETE QUEST')
        if skip:
            touch(skip)
        elif timer:
            touch(timer)
            time.sleep(int(timer[0].split()[1])+4)
        elif complete:
            touch(complete)
            if complete[0] == 'COMPLETE QUEST':
                mark('Final set action requested')
        else:
            scroll()
    else:
        raise RuntimeError('No feedback screen')
    mark('Submitting feedback and checking completion reward')
    reward,_ = find(r'\+\d+ XP')
    press('PERFECT')
    find('WORKOUT SAVED ON DEVICE')
    mark('Confirmed on-device save')
    report,_ = find(r'\+\d+ XP')
    assert reward[0] == report[0]
    total = int(report[0][1:].split()[0])
    assert 0 < total < 200
    press('RETURN TO SYSTEM', True)
    mark('Comparing reward with the balance on Status')
    assert status_xp() == total
    mark('Verifying one completed history entry and matching set count')
    row = progress(total, count)
    time.sleep(2)
    return total, count, row

def verify(history, preview=False):
    total, count, row = history
    find('WELCOME, PLAYER')
    assert status_xp() == total
    mark('Profile XP matches exactly one reward')
    assert progress(total, count) == row
    mark('One matching history entry and unchanged sets')
    press('QUESTS')
    if preview:
        technique()
    _,items = find('CLEARED(?:[, ].*)?', True)
    assert any(it[0].startswith('CLEARED') and it[2].get('enabled') == 'false' for it in items)
    mark('Completed quest cannot be started again')
    press('STATUS')
    find('CHARACTER DATA')
    press('EDIT PROTOCOL', True)
    selection,_ = find('BUILD STRENGTH.*')
    assert selection[2].get('checked') == 'true' or re.search(r'\bACTIVE\b', selection[2].get('content-desc', ''))
    mark('Non-default onboarding selection retained')


def technique():
    # The completed quest still lists the planned movements. Open its actual modal.
    button, _ = find(r'VIEW TECHNIQUE · .+ · \d+ × .*', True, True)
    exercise = button[0].split(' · ')[1]
    find('TECHNIQUE · PREVIEW ONLY')
    find(re.escape(exercise))
    first, _ = find(r'SHOW .+ POSITION', True, True)
    find(r'(?!' + re.escape(first[0]) + r'$)SHOW .+ POSITION')
    # Scroll back to the top even on small displays.
    adb('shell', 'input', 'swipe', '515', '530', '515', '2000', '450')
    time.sleep(0.7)
    press('BACK TO PLAN')
    find(re.escape(button[0]))
    mark('Correct technique modal, manual phase change and return to plan')


def scenario(name, copies, baseline):
    require(baseline in (24, 25), 'Unexpected baseline')
    guard(name)
    shell('cmd', 'connectivity', 'airplane-mode', 'enable')
    shell('svc', 'wifi', 'disable')
    time.sleep(3)
    offline(name)
    require(not shell('pm', 'list', 'packages', PACKAGE), 'AVD already contains the app')
    shell('wm', 'dismiss-keyguard')
    shell('wm', 'size', '1080x2400')
    shell('wm', 'density', '300')
    shell('svc', 'power', 'stayon', 'true')
    shell('settings', 'put', 'system', 'screen_off_timeout', '1800000')
    shell('settings', 'put', 'global', 'auto_time_zone', '0')
    zone = 'Asia/Singapore' if time.gmtime().tm_hour < 12 else 'Pacific/Honolulu'
    shell('cmd', 'alarm', 'set-timezone', zone)
    require(shell('getprop', 'persist.sys.timezone') == zone, 'Timezone unavailable')
    mark('Offline Android 14 confirmed, installing baseline')
    before = install(name, copies, baseline)
    launch()
    history = train()
    launch()
    verify(history)
    mark('Installing 26 in place')
    require(install(name, copies, 26) == before, 'App ID or first install time changed')
    for preview in (True, False):
        launch()
        verify(history, preview)
    mark('PASS profile selection, session, sets and XP after both upgraded cold starts')


if __name__ == '__main__':
    require(__debug__ and os.environ.get('RUNNER_ENVIRONMENT') == 'github-hosted',
            'Dedicated hosted test only')
    root = Path(os.environ['RUNNER_TEMP'])
    old = int(sys.argv[1])
    copies = {code: (root / f'{code}.apk', (root / f'{code}.sha256').read_text().strip())
              for code in (old, 26)}
    try:
        scenario(f'smoke{old}', copies, old)
    except Exception as error:
        tb = error.__traceback__
        while tb:
            if tb.tb_frame.f_code.co_filename == __file__:
                mark('Stopped at UI script line %d' % tb.tb_lineno)
            tb = tb.tb_next
        raise
