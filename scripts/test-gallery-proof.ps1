param([switch]$Browser)
$ErrorActionPreference='Stop'
$container="mood-proof-$([guid]::NewGuid().ToString('N'))"
$OutputEncoding=[Text.UTF8Encoding]::new($false)
$root=Split-Path $PSScriptRoot
$initial=Get-Content (Join-Path $root 'supabase/migrations/20260519090000_gallery_v2_data_contract_permissions.sql') -Raw -Encoding utf8
$start=$initial.IndexOf('CREATE TABLE IF NOT EXISTS public.gallery_selection_batches')
$batch=$initial.Substring($start,$initial.IndexOf('CREATE TABLE IF NOT EXISTS public.gallery_filter_jobs')-$start)
$migration=Get-Content (Join-Path $root 'supabase/migrations/20261225090000_gallery_proofing.sql') -Raw -Encoding utf8
$migration+="`n"+(Get-Content (Join-Path $root 'supabase/migrations/20261225120000_gallery_review.sql') -Encoding utf8 -Raw)
$test=(Get-Content (Join-Path $PSScriptRoot 'gallery-proof.fixture.sql') -Encoding utf8 -Raw).Replace('-- MIGRATE',"$batch`n$migration")
try {
  docker run --rm -d --network none --name $container -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17-alpine
  if($LASTEXITCODE){throw 'Postgres startup failed'}
  for($i=0;$i -lt 40;$i++){Start-Sleep -Milliseconds 500; docker exec $container pg_isready -h 127.0.0.1 -U postgres 2>$null | Out-Null; if(!$LASTEXITCODE){break}}
  $test | docker exec -i $container psql -q -U postgres -v ON_ERROR_STOP=1
  if($LASTEXITCODE){throw 'Proofing regression failed'}
  $setup=@"
  insert into galleries(id,contract_id,selection_limit,proofing_enabled)
    select '11111111-1111-1111-1111-111111111111',id,1,true from contracts limit 1;
  insert into gallery_images(id,gallery_id,file_name)
    select gen_random_uuid(),'11111111-1111-1111-1111-111111111111',name from (values ('race1.jpg'),('race2.jpg')) x(name);
"@
  $setup | docker exec -i $container psql -q -U postgres -v ON_ERROR_STOP=1
  if($LASTEXITCODE){throw 'Concurrency fixture failed'}
  docker exec -d $container psql -q -U postgres -v ON_ERROR_STOP=1 -c "begin; update gallery_images set is_selected=true where file_name='race1.jpg'; select pg_sleep(2); commit;"
  $ready=$false
  for($i=0;$i -lt 15;$i++){
    $waiting=docker exec $container psql -U postgres -Atc "select count(*) from pg_stat_activity where wait_event='PgSleep'"
    if($waiting -eq '1'){$ready=$true;break}
    Start-Sleep -Milliseconds 70
  }
  if(!$ready){throw 'Did not observe concurrent transaction'}
  $conflict=docker exec $container psql -q -U postgres -v ON_ERROR_STOP=1 -c "update gallery_images set is_selected=true where file_name='race2.jpg'" 2>&1
  if(!$LASTEXITCODE -or "$conflict" -notmatch "guard_proof_draft"){throw 'Quota lock failed'}
  $winner=docker exec $container psql -U postgres -Atc "select file_name from gallery_images where file_name like 'race%' and is_selected"
  if("$winner" -ne 'race1.jpg'){throw 'Unexpected winner'}
  Write-Output 'PASS two real PostgreSQL sessions, one remaining slot'
  if($Browser){
    Push-Location $root
    try {
      node scripts/test-proof-mobile.cjs $container
      if($LASTEXITCODE){throw 'UI integration failed'}
    } finally { Pop-Location }
  }
} finally {
  docker rm -fv $container | Out-Null
  if(docker ps -aq --filter "name=^/$container$"){throw 'Container cleanup failed'}
}
