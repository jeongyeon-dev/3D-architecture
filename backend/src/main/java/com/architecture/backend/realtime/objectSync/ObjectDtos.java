package com.architecture.backend.realtime.objectSync;

import java.util.UUID;

import com.fasterxml.jackson.annotation.JsonAlias;

import tools.jackson.databind.JsonNode;

public class ObjectDtos {
    public record ObjectEditState(
        UUID objectId,
        JsonNode data
    ) {
    }

    /* 역 직렬화 문제 */
    public record ObjectSyncMessage(
        String type,

        @JsonAlias("userId")
        Integer userId,

        @JsonAlias("projectId")
        Integer projectId,

        @JsonAlias("objectId")
        UUID objectId,

        @JsonAlias("parentObjectId")
        UUID parentObjectId,

        @JsonAlias("sessionId")
        String sessionId,
        
        JsonNode data
    ) {
    }

    public record ObjectEditDeniedMessage(
        String type,
        UUID objectId,
        JsonNode data
    ) {
    }
}
