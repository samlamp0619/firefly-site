// 个人凭据独立于账号资料、站点设置和对话记录。只在用户主动请求时解密。
import {
  atomic, ChatError, checkKey, checkRevision, endpoint, openKey, personalCompletion,
  read, requestModels, seal, validModel, write,
} from "./chat-ai.mjs";

export function loadPersonal(uid) {
  return read("chat-keys", uid + ".json") || {revision:0, enabled:false};
}

export function personalView(p) {
  const {revision, enabled, provider, model, baseUrl} = p;
  return {revision, enabled, hasKey:!!p.sealed, provider, model, baseUrl};
}

// 绑定账号、密码重置版本和完整服务地址，不能把其他用户或站点的密文移作己用。
function scope(uid, user, connection) {
  return JSON.stringify(["user-chat-v1", uid, user.pwdAt, user.passwordResetAt, connection.provider, endpoint(connection)]);
}
function connectionFor(body) {
  const base = endpoint(body);
  if (body.provider !== "custom") return {provider:body.provider};
  if (new URL(base).port) throw new ChatError("自定义服务仅支持标准 HTTPS 端口 443");
  return {provider:"custom", baseUrl:base};
}
function credential(uid, user, p, connection, value) {
  if (value !== undefined && value !== "") {
    const key = checkKey(value);
    if (connection.baseUrl?.includes(key)) throw new ChatError("服务地址中不能包含 API Key");
    return key;
  }
  if (!p.sealed || p.provider !== connection.provider || p.baseUrl !== connection.baseUrl)
    throw new ChatError("请为当前服务商和地址填写新的 API Key");
  return openKey(p.sealed, scope(uid,user,connection));
}

export async function personalModels({uid,user,body}) {
  const p = loadPersonal(uid);
  checkRevision(p, body);
  const connection = connectionFor(body);
  const key = credential(uid, user, p, connection, body.apiKey);
  const models = await requestModels(connection, key);
  checkRevision(loadPersonal(uid), body);
  return models;
}

export function updatePersonal({uid,user,body}) {
  return atomic(() => {
    const p = loadPersonal(uid);
    checkRevision(p, body);
    const revision = p.revision + 1;
    let next;
    if (body.action === "delete") {
      // 仅保留递增版本号，避免旧设备重新提交过期设置。
      next = {revision, enabled:false};
    } else if (body.action === "disable") {
      next = {...p, revision, enabled:false};
    } else if (body.action === "enable") {
      const connection = connectionFor(body);
      const key = credential(uid, user, p, connection, body.apiKey);
      if (!validModel(body.model) || body.model.includes(key)) throw new ChatError("请填写有效的模型 ID");
      next = {...connection, model:body.model, revision, enabled:true, sealed:seal(key, scope(uid,user,connection))};
    } else {
      throw new ChatError("未知的个人密钥操作");
    }
    write("chat-keys", uid + ".json", next);
    return next;
  });
}

export function replyWithPersonal(uid, user, p, text, history) {
  const connection = connectionFor(p);
  const key = openKey(p.sealed, scope(uid,user,connection));
  return personalCompletion({...connection, model:p.model}, key, text, history);
}
