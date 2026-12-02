import { loadFloor } from "../tools/floor-tool.js";
import { loadPlatform } from "../tools/platform-tool.js";
import { loadWall, loadWallData } from "../tools/wall-tool.js";
import { loadRoof } from "../tools/roof-tool.js";
import { loadWindow } from "../tools/window-tool.js";

export function loadProject(objects, scene) {
    if (!Array.isArray(objects)) {
        return;
    }

    for (const object of objects) {
        switch (object.type) {
            case "floor":
                loadFloor(scene, object.data, object.id);
                break;
            case "platform":
                loadPlatform(scene, object.data, object.id);
                break;
            case "wall-face":

                /* !!임시 코드!! */
                if (!object.data) {
                    console.error(`벽 ${object.id}의 데이터가 없습니다.`);
                    break;
                }
                const { mesh, windows } = loadWall(scene, object);

                /* 창문이 있을 경우 => 창문 로드: 벽 절편화 */
                if (windows.length > 0) {
                    loadWindow(scene, mesh, windows);
                }
                break;
            case "roof":
                loadRoof(scene, object.data, object.id);
                break;
            case "wall-data":
                loadWallData(object.data, object.id);
                break;
        }
    }
}