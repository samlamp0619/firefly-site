// 已停用电脑间旧文件同步。保留历史数据，不读写同步存储。
export function onRequest() {
  return Response.json({ok:false, error:"同步接口已停用"}, {
    status:410, headers:{"Cache-Control":"no-store"},
  });
}
