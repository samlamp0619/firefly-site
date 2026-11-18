/**
 * 模块解析钩子
 * ============================================================
 * edge-functions/api/*.js 里都写着：
 *
 *   import { getStore } from "@edgeone/pages-blob";
 *
 * 那个包只在 EdgeOne 运行时存在，Node 上装不到（也不需要）。
 * 这个钩子把这条 import 重定向到 server/store.js，也就是 SQLite 版。
 *
 * 这样 19 个接口文件一个字都不用改，EdgeOne 和自建服务器共用同一份代码。
 * ============================================================
 */
import { pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const STORE_URL = pathToFileURL(join(HERE, "store.js")).href;

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "@edgeone/pages-blob") {
    return { url: STORE_URL, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}
