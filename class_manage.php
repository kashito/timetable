<?php require_once __DIR__.'/admin_page_guard.php'; requireAdminPage('class_manage.html'); ?>
<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>クラス管理</title><link rel="stylesheet" href="workspace-ui.css?v=20260912-r24"><link rel="stylesheet" href="directory-manage.css?v=20261221-class-period"><script src="staff-auth.js?v=20261014-homework-loading" data-staff="required"></script><script defer src="workspace-ui.js?v=20261106-withdrawal"></script></head><body><main class="workspace-page"><h1>クラス管理</h1><p class="lede">新しいクラスの作成、名前の変更、複製、参加生徒の管理ができます。不要になったクラスを非表示にしたり、未使用のクラスを削除したりできます。</p><section id="classManagePanel" hidden>
<fieldset class="class-period" aria-describedby="classPeriodStatus">
  <legend>授業予定の集計期間</legend>
  <div class="class-period-controls">
    <label>開始日<input id="classPeriodFrom" type="date" aria-describedby="classPeriodStatus"></label>
    <label>終了日<input id="classPeriodTo" type="date" aria-describedby="classPeriodStatus"></label>
    <div class="class-period-actions">
      <button class="ws-button" id="classPeriodMonth" type="button">今月</button>
      <button class="ws-button" id="classPeriodAll" type="button">全期間</button>
    </div>
  </div>
  <p id="classPeriodStatus" class="ws-muted" role="status"></p>
</fieldset>
<div class="ws-controls"><button id="classManageCreate" class="ws-button primary" type="button">＋ 新しいクラスを作成</button><input id="classManageSearch" type="search" placeholder="クラス名で検索" aria-label="クラス名で検索"><label class="ws-check"><input id="classManageHidden" type="checkbox">非表示のクラスも表示</label><button id="classManageReload" class="ws-button">再読み込み</button></div><p class="ws-muted">複製ではクラス名と参加生徒を下書きにコピーします。授業予定は追加後にコマ生成で配置します。</p><p class="ws-muted">非表示にしても、登録済みの授業やカルテは残ります。</p><div id="classManageList"></div></section><p id="classManageMessage" class="ws-message" role="status"></p></main><dialog id="classEditDialog" class="ws-dialog directory-dialog"></dialog><script defer src="class-manage.js?v=20261221-class-period"></script><script src="admin-page-cache.js?v=20260910-r5"></script></body></html>
