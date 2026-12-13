import { loadFloor } from "../tools/floor-tool.js";
import { loadPlatform } from "../tools/platform-tool.js";

import { loadWall, loadWallData } from "../tools/wall-tool.js";
import { doWallTransform } from "../tools/wall-tool.js";

import { loadRoof } from "../tools/roof-tool.js";
import { loadWindow } from "../tools/window-tool.js";

export function loadProject(objects, scene, wallRegistry) {
    if (!Array.isArray(objects)) {
        return;
    }

    const loadedWalls = [];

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

                /* 인접 벽 데이터로 등록 */
                wallRegistry.registerWall(
                    object.data,
                    mesh
                );

                /* 얘도 임시 데이터 */
                loadedWalls.push({
                    mesh,
                    data: object.data,
                    windows
                });

                break;
            case "roof":
                loadRoof(scene, object.data, object.id);
                break;
            case "wall-data":
                loadWallData(object.data, object.id);
                break;
        }
    }

    /* 벽을 miter 계산에 맞게 변형하는 과정 */
    for (const { mesh, data, windows } of loadedWalls) {
        doWallTransform(
            data,
            mesh,
            wallRegistry
        );

        if (windows.length > 0) {
            loadWindow(scene, mesh, windows);
        }
    }
}